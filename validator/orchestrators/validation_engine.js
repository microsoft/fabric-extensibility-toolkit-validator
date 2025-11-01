/**
 * ValidationEngine
 * 
 * Orchestrates automated and interactive validators to execute complete validation workflows
 * for Microsoft Fabric workloads. Manages validator registration, test execution, result
 * aggregation, and comprehensive test statistics calculation.
 * 
 * Key Responsibilities:
 * - Register validators for different validation methods (MANIFEST_VALIDATOR, EDGE_TOOLS, MANUAL, etc.)
 * - Load and parse test specifications from _spec/testcases folder
 * - Execute validators against test cases based on validation method
 * - Group tests by validation method for batch execution
 * - Calculate comprehensive test statistics (pass rate, compliance, completion)
 * - Aggregate results from workload and item-level tests
 * - Generate validation reports with detailed test breakdowns
 * 
 * Supported Validation Methods:
 * - MANIFEST_VALIDATOR: Automated manifest field validation
 * - EDGE_TOOLS: Browser automation for UI testing
 * - MANUAL: Human verification tests
 * - IMAGE_VALIDATOR: Image dimension and quality validation
 * - VISUAL_VALIDATOR: Visual/UX compliance checking
 * - LINK_VALIDATOR: URL validation and HTTP checks
 * - ATTESTATION: Document attestation verification
 * 
 * @example
 * // Create and configure engine
 * const engine = new ValidationEngine();
 * engine.registerValidator(new ManifestValidator());
 * engine.registerValidator(new LinkValidator());
 * 
 * // Load test specification
 * await engine.loadTestSpec('Preview');
 * 
 * // Run validation
 * const context = new ValidationContext('1817519', 'Publisher.Workload', 'Preview');
 * await engine.runValidation(context);
 * 
 * // Get statistics
 * const stats = engine.getTestStatistics(context);
 * console.log(`Pass rate: ${stats.passRate}%`);
 */

const fs = require('fs').promises;
const path = require('path');
const ValidationContext = require('./validation_context');
const { TestStatus } = require('../validators');

class ValidationEngine {
    /**
     * Create a new ValidationEngine instance
     */
    constructor() {
        this.validators = new Map();
        this.logger = require('../utils/logger');
    }

    /**
     * Register a validator for a specific validation method
     * @param {BaseValidator} validator - Validator instance implementing BaseValidator interface
     * @throws {Error} If validator does not implement getSupportedMethod()
     * 
     * @example
     * const manifestValidator = new ManifestValidator();
     * engine.registerValidator(manifestValidator);
     */
    registerValidator(validator) {
        const method = validator.getSupportedMethod();
        
        if (!method) {
            throw new Error(`Validator ${validator.validatorName} does not return a method from getSupportedMethod()`);
        }
        
        this.validators.set(method, validator);
        this.logger.debug(`✅ Registered ${validator.validatorName} for method: ${method}`);
    }

    /**
     * Get all registered validation methods
     * @returns {Set<string>} Set of registered method names
     */
    getRegisteredMethods() {
        return new Set(this.validators.keys());
    }




    /**
     * Extract test cases from validation data structure
     * Returns references to original test objects (not copies) so validators can write to them
     * @param {Object} validationData - Workload validation data
     * @returns {Array<Object>} - Flat array of test case references
     */
    extractTestCasesFromValidation(validationData) {
        const testCases = [];
        
        if (!validationData || !validationData.testCases) {
            return testCases;
        }
        
        // Iterate through all categories
        for (const category in validationData.testCases) {
            const tests = validationData.testCases[category];
            
            // Check if this is a direct test object or a category of tests
            if (tests.testNumber) {
                // Direct test - add metadata without copying
                tests.category = category;
                testCases.push(tests);
            } else {
                // Category containing multiple tests
                for (const key in tests) {
                    if (tests[key].testNumber) {
                        // Add metadata without copying - return reference to original
                        tests[key].category = category;
                        testCases.push(tests[key]);
                    }
                }
            }
        }
        
        return testCases;
    }

    /**
     * Get required test cases for current stage
     * @returns {Array<Object>}
     */
    getRequiredTestCases() {
        const allTests = this.getAllTestCases();
        return allTests.filter(test => {
            const stageConfig = test.validation?.states?.[this.stage];
            return stageConfig?.required === true;
        });
    }

    /**
     * Run validation for specific tests
     * This is the main entry point for running filtered tests
     * @param {ValidationContext} context - Validation context with all necessary data
     * @param {Array<Object>} tests - Array of test objects to validate
     * @param {Object} options - Optional configuration
     * @param {string} options.type - Type of validation: 'workload' or 'item'
     * @param {string} options.name - Name for logging (workload name or item name)
     * @returns {Promise<Object>} Validation results
     */
    async runValidation(context, tests, options) {
        const { type = 'workload', name = 'Unknown', skipPassedTests = true } = options;
        
        this.logger.debug(`🚀 Running validation for ${type}: ${name}`);
        this.logger.debug(`📊 Tests to validate: ${tests.length}`);
        
        // Group tests by validation method
        const testsByMethod = this.groupTestCasesByMethod(tests);
        
        // Validate each group with appropriate validator
        for (const [method, methodTests] of Object.entries(testsByMethod)) {
            const validator = this.validators.get(method);
            
            if (!validator) {
                console.warn(`⚠️  No validator registered for method: ${method}`);
                // Write pending result to tests without validator
                methodTests.forEach(test => {
                    if (!test.validation) test.validation = { methods: {} };
                    if (!test.validation.methods) test.validation.methods = {};
                    if (!test.validation.methods[method]) test.validation.methods[method] = {};
                    
                    test.validation.methods[method].result = {
                        status: TestStatus.PENDING,
                        findings: [`No validator available for method: ${method}`],
                        actionsRequired: ['Register appropriate validator'],
                        extractedValue: '',
                        evidence: {},
                        timestamp: new Date().toISOString()
                    };
                    test.status = TestStatus.PENDING;
                });
                continue;
            }

            // Check if any previous validator requested to skip remaining tests
            let shouldSkipRemaining = false;
            for (const test of tests) {
                const methods = test.validation?.methods || {};
                for (const [methodName, methodData] of Object.entries(methods)) {
                    if (methodData.result?.skipRemainingTests) {
                        shouldSkipRemaining = true;
                        this.logger.debug(`Found skip flag from ${methodName} validator - skipping remaining tests`);
                        break;
                    }
                }
                if (shouldSkipRemaining) break;
            }

            if (shouldSkipRemaining) {
                this.logger.debug(`⏭️ Skipping ${methodTests.length} tests for ${method} due to previous skip request`);
                continue;
            }
            
            this.logger.debug(`\n📋 Validating ${methodTests.length} tests with ${validator.validatorName} (${method})...`);
            
            await validator.initialize(context);            
            
            try {
                // Validator writes results directly to testCase objects
                await validator.validateBatch(context, methodTests, options);
                
                // Get current stage from context metadata
                const metadata = await context.getMetadata();
                const validationStage = metadata?.stage;
                
                // Update test-level status based on all method results
                methodTests.forEach(test => {
                    test.status = this.calculateTestStatus(test, validationStage);
                });

                if(options.type === "Workload"){
                    await context.saveWorkloadTests();
                } else if(options.type === "Item") {
                    await context.saveItemTests(options.name)
                }
                
            } catch (batchError) {
                console.error(`❌ Error during validateBatch for ${method}: ${batchError.message}`);
                console.error(batchError.stack);
                
                // Write error results for tests that don't have results yet
                methodTests.forEach(test => {
                    const methodResult = test.validation?.methods?.[method]?.result;
                    if (!methodResult) {
                        if (!test.validation) test.validation = { methods: {} };
                        if (!test.validation.methods) test.validation.methods = {};
                        if (!test.validation.methods[method]) test.validation.methods[method] = {};
                        
                        test.validation.methods[method].result = {
                            status: TestStatus.FAIL,
                            finding: `Validation error: ${batchError.message}`,
                            actionsRequired: ['Fix validation error'],
                            extractedValue: '',
                            evidence: { error: batchError.message },
                            timestamp: new Date().toISOString()
                        };
                        test.status = TestStatus.FAIL;
                    }
                });
            }
        }
        
        // Generate report from testCase objects
        const report = this.generateReport(tests);
        
        this.logger.debug(`✅ Validation complete for ${type}: ${name}`);
        this.logger.debug(`   ${TestStatus.getIcon(TestStatus.PASS)} Passed: ${report.summary.passed}`);
        this.logger.debug(`   ${TestStatus.getIcon(TestStatus.FAIL)} Failed: ${report.summary.failed}`);
        this.logger.debug(`   ${TestStatus.getIcon(TestStatus.WARNING)} Warning: ${report.summary.warning}`);
        this.logger.debug(`   ${TestStatus.getIcon(TestStatus.PENDING)} Pending: ${report.summary.pending}`);
        this.logger.debug(`   ${TestStatus.getIcon(TestStatus.IGNORED)} Ignored: ${report.summary.ignored}`);

        return report;
    }


    /**
     * Group test cases by their validation methods
     * Supports multi-method tests - a test with multiple methods will appear in multiple groups
     * @param {Array<Object>} testCases - Test cases to group
     * @returns {Object} - Grouped by method
     */
    groupTestCasesByMethod(testCases) {
        const groups = {};
        
        this.logger.debug(`📊 Grouping ${testCases.length} test cases by validation method...`);
        
        testCases.forEach(testCase => {
            const methods = Object.keys(testCase.validation?.methods || {});
            
            if (methods.length === 0) {
                // No methods defined, default to MANUAL
                if (!groups['MANUAL']) {
                    groups['MANUAL'] = [];
                }
                groups['MANUAL'].push(testCase);
            } else {
                // Add test to ALL of its method groups (multi-method support)
                methods.forEach(method => {
                    if (!groups[method]) {
                        groups[method] = [];
                    }
                    groups[method].push(testCase);
                });
            }
        });
        
        // Log grouping results
        this.logger.debug('📋 Test Distribution by Method:');
        for (const [method, tests] of Object.entries(groups)) {
            this.logger.debug(`   ${method}: ${tests.length} tests`);
        }
        
        return groups;
    }

    /**
     * Generate validation report from testCase objects
     * Uses test-level status only (not individual method results)
     * @param {Array<Object>} testCases - Test cases with results written to them
     * @returns {Object} - Comprehensive report
     */
    generateReport(testCases) {
        // Create simple results from test-level status
        const results = testCases.map(testCase => ({
            testNumber: testCase.testNumber,
            name: testCase.name,
            description: testCase.description,
            category: testCase.category,
            status: testCase.status || TestStatus.PENDING,
            validation: testCase.validation
        }));
        
        // Reorganize testCases back into categories for proper structure
        const categorizedTestCases = {};
        testCases.forEach(testCase => {
            const category = testCase.category || 'uncategorized';
            const key = testCase.testNumber;
            
            if (!categorizedTestCases[category]) {
                categorizedTestCases[category] = {};
            }
            
            categorizedTestCases[category][key] = testCase;
        });
        
        const report = {
            stage: this.stage,
            timestamp: new Date().toISOString(),
            summary: {
                total: testCases.length,
                passed: 0,
                failed: 0,
                warning: 0,
                pending: 0,
                ignored: 0,
            },
            byCategory: {},
            byMethod: {},
            byTeam: {},
            results: results,
            testCases: categorizedTestCases
        };

        // Calculate summary statistics from test-level status only
        testCases.forEach(testCase => {
            const status = testCase.status || TestStatus.PENDING;
            
            if (TestStatus.isPassing(status)) {
                report.summary.passed++;
            } else if (TestStatus.isFailing(status)) {
                report.summary.failed++;
            } else if (TestStatus.isWarning(status)) {
                report.summary.warning++;
            } else if (TestStatus.isIgnored(status)) {
                report.summary.ignored++;
            } else {
                report.summary.pending++;
            }
        });

        // Calculate compliance percentage
        const completed = report.summary.passed + report.summary.failed + report.summary.warning;
        report.summary.completionRate = completed > 0 
            ? Math.round((completed / report.summary.total) * 100) 
            : 0;
        
        report.summary.passRate = completed > 0 
            ? Math.round((report.summary.passed / completed) * 100) 
            : 0;

        this.logger.debug(`📊 Validation Summary:`);
        this.logger.debug(`   ${TestStatus.getIcon(TestStatus.PASS)} Passed: ${report.summary.passed}`);
        this.logger.debug(`   ${TestStatus.getIcon(TestStatus.FAIL)} Failed: ${report.summary.failed}`);
        this.logger.debug(`   ${TestStatus.getIcon(TestStatus.WARNING)} Warning: ${report.summary.warning}`);
        this.logger.debug(`   ${TestStatus.getIcon(TestStatus.PENDING)} Pending: ${report.summary.pending}`);
        this.logger.debug(`   ${TestStatus.getIcon(TestStatus.IGNORED)} Ignored: ${report.summary.ignored}`);
        this.logger.debug(`   📈 Completion: ${report.summary.completionRate}%`);
        this.logger.debug(`   🎯 Pass Rate: ${report.summary.passRate}%`);

        return report;
    }

    // ==================== TEST ANALYSIS METHODS ====================

    /**
     * Determine which tests still need to be run
     * Returns references to original test objects (not copies) so validators can write to them
     * @param {Object} validationData - Validation file data (workload or item)
     * @returns {Object} - Test statistics with array of test references
     */
    getTestsToRunStats(validationData) {
        if (!validationData || !validationData.testCases) {
            return { pending: 0, completed: 0, total: 0, tests: [] };
        }

        const stats = {
            pending: 0,
            completed: 0,
            total: 0,
            tests: []
        };

        // Iterate through all test categories
        for (const category in validationData.testCases) {
            const tests = validationData.testCases[category];

            for (const testNumber in tests) {
                const test = tests[testNumber];
                
                // Defensive check: Skip if test is not a valid object
                if (typeof test !== 'object' || test === null) {
                    console.warn(`⚠️ Warning: Test ${testNumber} in category ${category} is not a valid object (type: ${typeof test}). Skipping...`);
                    continue; // Skip this test and move to next
                }
                
                stats.total++;

                //Failing tests should runn agian. 
                if (TestStatus.isCompleted(test.status) && 
                    !TestStatus.isFailing(test.status)) {
                    stats.completed++;
                } else {
                    stats.pending++;
                    // Add metadata to the original test object and push reference (not a copy)
                    test.category = category;
                    stats.tests.push(test);
                }
            }
        }

        return stats;
    }



    /**
     * Calculate test status based on all validation methods
     * Test status should only be PASS/FAIL/WARNING if ALL methods are complete
     * Uses stage-specific failOnStatus to determine if failure should be FAIL, WARNING, or ERROR
     * @param {Object} test - Test object with validation methods
     * @param {string} validationStage - Current validation stage ('Preview' or 'GA')
     * @returns {string} - Overall test status (PASS/FAIL/WARNING/ERROR/PENDING/IGNORED)
     */
    calculateTestStatus(test, validationStage) {

        //ignoring 
        if (!test.validation || !test.validation.methods) {
            return TestStatus.IGNORED;
        }

        const methods = test.validation.methods;
        const methodNames = Object.keys(methods);
        
        if (methodNames.length === 0) {
            return TestStatus.IGNORED;
        }

        let allComplete = true;
        let hasFailure = false;
        let hasWarning = false;
        let hasIgnored = false;

        // Check all methods
        for (const methodName of methodNames) {
            const method = methods[methodName];

            // Skip if method or result is undefined
            if (!method || !method.result) {
                allComplete = false;
                continue;
            }

            const methodStatus = method.result.status;
            if (!TestStatus.isCompleted(methodStatus)) {
                allComplete = false;
            } else if (TestStatus.isFailing(methodStatus)) {
                hasFailure = true;
            } else if (TestStatus.isWarning(methodStatus)) {
                hasWarning = true;
            } else if (TestStatus.isIgnored(methodStatus)) {
                hasIgnored = true;
            }
        }

        // If not all methods are complete, status is PENDING
        if (!allComplete) {
            return TestStatus.PENDING;
        }
        // Get stage-specific configuration
        const stageConfig = test[validationStage] || {};
        const failOnStatus = stageConfig.failOnStatus || TestStatus.FAIL;
        const required = stageConfig.required || true;

        if(TestStatus.isIgnored(failOnStatus) && hasIgnored){
            return required ? TestStatus.FAIL : TestStatus.WARNING;
        } else if(TestStatus.isWarning(failOnStatus) && (hasWarning || hasFailure)){
            return required ? TestStatus.FAIL : TestStatus.WARNING;
        } else if(TestStatus.isFailing(failOnStatus) && hasFailure){
            return required ? TestStatus.FAIL : TestStatus.WARNING;
        } else {
            return TestStatus.PASS;
        }
    }

    /**
     * Get test statistics of validation state
     * @param {ValidationContext} context - Validation context
     * @returns {Promise<Object>} - Test statistics
     */
    async getTestStatistics(context) {
        if (!context) {
            return { 
                totalTests: 0, 
                completedTests: 0, 
                pendingTests: 0,
                passedTests: 0,
                failedTests: 0,
                warningTests: 0,
                ignoredTests: 0,
                passRate: 0,
                compliancePercentage: 0,
                completionPercentage: 0,
                workload: null,
                items: {}
            };
        }

        const summary = {
            totalTests: 0,
            completedTests: 0,
            pendingTests: 0,
            passedTests: 0,
            failedTests: 0,
            warningTests: 0,
            ignoredTests: 0,
            workload: null,
            items: {}
        };

        // Workload stats with breakdown
        const workloadTests = await context.getWorkloadTests();
        if (workloadTests) {
            const workloadStats = this.getTestsToRunStats(workloadTests);
            const detailedStats = this._countTestsByStatus(workloadTests);
            
            // Store workload breakdown
            summary.workload = {
                totalTests: workloadStats.total,
                completedTests: workloadStats.completed,
                pendingTests: workloadStats.pending,
                passedTests: detailedStats.passed,
                failedTests: detailedStats.failed,
                warningTests: detailedStats.warning,
                ignoredTests: detailedStats.ignored,
            };
            
            // Add to overall totals
            summary.totalTests += workloadStats.total;
            summary.completedTests += workloadStats.completed;
            summary.pendingTests += workloadStats.pending;
            summary.passedTests += detailedStats.passed;
            summary.failedTests += detailedStats.failed;
            summary.warningTests += detailedStats.warning;
            summary.ignoredTests += detailedStats.ignored;
        }

        // Item stats with per-item breakdown
        const itemTestsDict = await context.getAllItemTests();
        if (itemTestsDict) {
            for (const [itemName, itemTest] of Object.entries(itemTestsDict)) {
                const itemStats = this.getTestsToRunStats(itemTest);
                const detailedStats = this._countTestsByStatus(itemTest);
                
                // Store item breakdown
                summary.items[itemName] = {
                    totalTests: itemStats.total,
                    completedTests: itemStats.completed,
                    pendingTests: itemStats.pending,
                    passedTests: detailedStats.passed,
                    failedTests: detailedStats.failed,
                    warningTests: detailedStats.warning,
                    ignoredTests: detailedStats.ignored,
                };
                
                // Add to overall totals
                summary.totalTests += itemStats.total;
                summary.completedTests += itemStats.completed;
                summary.pendingTests += itemStats.pending;
                summary.passedTests += detailedStats.passed;
                summary.failedTests += detailedStats.failed;
                summary.warningTests += detailedStats.warning;
                summary.ignoredTests += detailedStats.ignored;
            }
        }

        // Calculate percentages
        if (summary.completedTests > 0) {
            summary.passRate = Math.round((summary.passedTests / summary.completedTests) * 100);
        } else {
            summary.passRate = 0;
        }

        if (summary.totalTests > 0) {
            summary.compliancePercentage = Math.round((summary.passedTests / summary.totalTests) * 100);
            summary.completionPercentage = Math.round((summary.completedTests / summary.totalTests) * 100);
        } else {
            summary.compliancePercentage = 0;
            summary.completionPercentage = 0;
        }

        return summary;
    }

    /**
     * Count tests by status (PASS, FAIL, WARNING)
     * @param {Object} validationData - Validation data object
     * @returns {Object} - Counts of tests by status
     * @private
     */
    _countTestsByStatus(validationData) {
        const counts = {
            passed: 0,
            failed: 0,
            warning: 0,
            ignored: 0
        };

        if (!validationData || !validationData.testCases) {
            return counts;
        }

        // Iterate through all test categories
        for (const category in validationData.testCases) {
            const tests = validationData.testCases[category];

            for (const testNumber in tests) {
                const test = tests[testNumber];
                const status = test.status ? test.status.toUpperCase() : TestStatus.PENDING;

                if (TestStatus.isPassing(status)) {
                    counts.passed++;
                } else if (TestStatus.isFailing(status)) {
                    counts.failed++;
                } else if (TestStatus.isWarning(status)) {
                    counts.warning++;
                } else if (TestStatus.isIgnored(status)) {
                    counts.ignored++;
                }
            }
        }

        return counts;
    }

    /**
     * Mark all tests in a test data structure as FAIL with a specific reason
     * @param {Object} testData - Test data object (workload or item tests)
     * @param {string} reason - Reason for marking tests as failed
     * @returns {Object} - Modified test data with all tests marked as FAIL
     */
    markAllTestsAsFailed(testData, reason = 'Validation failed - workload does not meet certification requirements') {
        if (!testData || !testData.testCases) {
            throw new Error('Invalid test data structure - testCases property is required');
        }

        const timestamp = new Date().toISOString();
        const failedTestData = JSON.parse(JSON.stringify(testData)); // Deep clone

        // Process each category
        for (const [categoryKey, categoryData] of Object.entries(failedTestData.testCases)) {
            for (const [testKey, testData] of Object.entries(categoryData)) {
                // Mark test as FAIL
                testData.status = 'FAIL';

                // Mark all validation methods as FAIL
                if (testData.validation && testData.validation.methods) {
                    for (const [methodKey, methodConfig] of Object.entries(testData.validation.methods)) {
                        // Preserve original config but add failed result
                        testData.validation.methods[methodKey] = {
                            config: methodConfig.config || {},
                            result: {
                                status: 'FAIL',
                                extractedValue: '',
                                evidence: {
                                    reason: reason,
                                    rejectedWithoutTesting: true
                                },
                                validationTime: 0,
                                validatedBy: 'RejectWithoutTesting',
                                timestamp: timestamp,
                                findings: [reason],
                                actionsRequired: ['Workload must be available in validation tenant to complete certification']
                            }
                        };
                    }
                }
            }
        }

        return failedTestData;
    }
}

module.exports = ValidationEngine;
