/**
 * Validation Task
 * Handles complete workload validation workflow
 */
const chalk = require('chalk');
const inquirer = require('inquirer');
const ValidationTaskBase = require('./validation_task_base');
const ValidationContext = require('./validation_context');
const { getGroupChoices, getDefaultGroups, isValidGroup } = require('../validators/test_groups');
const logger = require('../utils/logger');


class ValidationTaskTest extends ValidationTaskBase {
    constructor(options = {}) {
        super('Workload Tester', options);
    }

    validateOptions() {
        if (!this.options.workloadName) {
            throw new Error('Please provide: --workload-name');
        }
        
        // Set default stage if not provided
        if (!this.options.workloadStage) {
            const config = require('../config');
            this.options.workloadStage = config.validation.defaultStage;
            console.log(`ℹ️ Using default validation stage: ${this.options.workloadStage}`);
        }
    }

    async execute() {
               
        // Step 2.1: Download manifest (if not resuming or not present)
        await this.downloadManifest();

        // Step 2.2: Create validation files (if not present)
        await this.createValidationFiles();

        // Step 2.3: Select validation scope (interactive)
        const validationScope = await this.selectValidationScope();

        // Step 2.4: Run validations
        await this.runValidations(validationScope);

        // Step 2.5: Check completion and handle results
        await this.handleResults();

    }
    

    /**
     * Step 2.1: Download manifest
     */
    async downloadManifest() {

        const metadata = await this.context.getMetadata();
        // Check if manifest already exists using ValidationContext
        const manifest = await this.context.getManifest();
        
        if(!manifest) {
            this.logStep(`📥`, `Downloading workload manifest...`);

            try {
                // Download manifest - downloader returns manifest data
                const manifest = await this.manifestDownloader.downloadManifest(
                    metadata.workloadName,
                    this.context._getValidationDirectory()
                );        
                if(manifest) {
                    this.context.setManifest(manifest);
                    await this.context.saveManifest(this.context.manifest);
                    const metadata = await this.context.getMetadata();
                    
                    // Add artifacts to metadata if not available
                    if (!metadata.artifacts) {
                        metadata.artifacts = [];
                    }
                    
                    // Add all items with their names to the metadata artifacts section
                    for (const item of manifest.artifacts) {
                        const artifactEntry = { name: item.name };
                        // Check if artifact already exists to avoid duplicates
                        if (!metadata.artifacts.find(a => a.name === item.name)) {
                            metadata.artifacts.push(artifactEntry);
                        }
                    }
                    
                    this.context.setMetadata(metadata);
                    await this.context.saveMetadata();
                    this.logSuccess(`Manifest downloaded successfully`);
                } else {
                    throw new Error('Manifest download returned no data');
                }
            } catch (error) {
                this.logError('Manifest download failed - you may need to download it manually', error);
                throw error;
            }
        }
    }

    /**
     * Step 2.2: Create validation files
     */
    async createValidationFiles() {
        // Check if validation files already exist using ValidationContext
        //TODO optimize logic to check for individual item files if they exist
        var workloadTests = await this.context.getWorkloadTests();
        if (workloadTests) {
            this.logInfo('Validation files already exist - skipping creation');
            return;
        }

        this.logStep(`📁`, `Creating validation files...`);
        try {

            workloadTests = await ValidationContext.loadTestCaseTemplateWorkload();
            this.context.setWorkloadTests(workloadTests);
            await this.context.saveWorkloadTests();

            const metadata = await this.context.getMetadata()

            // Ask the user which artifacts should be tested (default: all are selected)
            let selectedArtifacts = metadata.artifacts || [];
            
            if (selectedArtifacts.length > 0) {
                const artifactAnswer = await inquirer.prompt([
                    {
                        type: 'checkbox',
                        name: 'artifacts',
                        message: '📦 Select artifacts to create validation files for:',
                        choices: selectedArtifacts.map(artifact => ({
                            name: artifact.name,
                            value: artifact,
                            checked: true // Default: all artifacts selected
                        })),
                        validate: (input) => {
                            if (input.length === 0) {
                                return 'Please select at least one artifact to test';
                            }
                            return true;
                        }
                    }
                ]);
                
                selectedArtifacts = artifactAnswer.artifacts;
                this.logInfo(`📋 Selected ${selectedArtifacts.length} artifact(s) for validation`);
            }

            // Create item validation files for selected artifacts
            for (const item of selectedArtifacts) {

                const itemTests = await ValidationContext.loadTestCaseTemplateItem();
                this.context.setItemTests(item.name, itemTests);
            }
            await this.context.saveAllItemTests();

            this.logSuccess(`Validation files created: ${selectedArtifacts.length} item(s) + 1 workload`);

        } catch (error) {
            this.logError('Validation file creation failed', error);
            throw error;
        }
    }

    /**
     * Step 2.3: Select validation scope
     */
    async selectValidationScope() {
        this.logStep(`📋`, `Validation Scope Selection`);

        // Check if testId is provided in options (CLI argument)
        if (this.options.testId) {
            this.logInfo(`📊 Validation scope: Single Test ${this.options.testId} (from CLI)`);
            return {
                groups: [],
                methods: Array.from(this.validationEngine.getRegisteredMethods()),
                runAll: false,
                testId: this.options.testId
            };
        }

        // Get available methods from registered validators
        const availableMethods = this.validationEngine.getRegisteredMethods();
        const allMethods = Array.from(availableMethods);

        // Ask for validation mode
        const modeAnswer = await inquirer.prompt([
            {
                type: 'list',
                name: 'mode',
                message: '🔍 How would you like to validate?',
                choices: [
                    { name: 'Run all tests (Standard)', value: 'all' },
                    { name: 'Select specific groups (Product, UX, etc.)', value: 'groups' },
                    { name: 'Run specific test case', value: 'single' }
                ]
            }
        ]);

        const answers = {
            groups: [],
            methods: allMethods,
            runAll: false,
            testId: null
        };

        if (modeAnswer.mode === 'all') {
            answers.runAll = true;
            this.logInfo(`📊 Validation scope: Run ALL tests`);
        } else if (modeAnswer.mode === 'single') {
            const testAnswer = await inquirer.prompt([
                {
                    type: 'input',
                    name: 'testId',
                    message: 'Enter Test ID (e.g. 1.2.1):',
                    validate: (input) => {
                        if (!input || input.trim() === '') {
                            return 'Please enter a test ID';
                        }
                        return true;
                    }
                }
            ]);
            answers.testId = testAnswer.testId.trim();
            this.logInfo(`📊 Validation scope: Single Test ${answers.testId}`);
        } else {
            // Select groups
            const groupAnswer = await inquirer.prompt([
                {
                    type: 'checkbox',
                    name: 'groups',
                    message: '👥 Select groups to validate for:',
                    choices: getGroupChoices(),
                    validate: (input) => {
                        if (input.length === 0) {
                            return 'Please select at least one group';
                        }
                        return true;
                    }
                }
            ]);
            answers.groups = groupAnswer.groups;
            this.logInfo(`📊 Validation scope: Groups: ${answers.groups.join(', ')}`);
        }

        return answers;
    }

    /**
     * Filter tests based on validation scope (methods, groups)
     * 
     * This method provides centralized filtering logic that works with both workload
     * and item test structures. It filters tests based on:
     * - Validation methods (MANIFEST_VALIDATOR, LINK_VALIDATOR, etc.)
     * - Group assignments (Product, UX, Engineering)
     * - runAll flag (bypasses all filtering)
     * 
     * @param {Array<Object>} tests - Array of test objects to filter
     *   Each test object should have: { category, key, testNumber }
     * @param {Object} validationData - Validation data containing testCases structure
     *   Structure: { testCases: { [category]: { [testNumber]: testData } } }
     * @param {Object} scope - Validation scope with filtering criteria
     * @param {boolean} scope.runAll - If true, return all tests without filtering
     * @param {Array<string>} scope.methods - Array of validation method names to include
     * @param {Array<string>} scope.groups - Array of group names to include
     * @returns {Array<Object>} Filtered array of tests matching the scope criteria
     * 
     * @example
     * const scope = {
     *   runAll: false,
     *   methods: ['MANIFEST_VALIDATOR', 'LINK_VALIDATOR'],
     *   groups: ['Product', 'UX']
     * };
     * const filtered = this.filterTestsByScope(allTests, workloadValidation, scope);
     */
    filterTestsByScope(tests, validationData, scope) {
        // If specific test ID is requested
        if (scope.testId) {
            return tests.filter(test => test.testNumber === scope.testId);
        }

        // If runAll is true, return all tests
        if (scope.runAll) {
            return tests;
        }

        // Filter tests based on validation methods and group
        return tests.filter(test => {
            // Get test data from testCases structure
            const testData = validationData.testCases[test.category]?.[test.testNumber];
            
            if (!testData) {
                // If test data not found, exclude it
                return false;
            }


            // Check validation methods
            if (scope.methods && scope.methods.length > 0) {
                if (testData.validation && testData.validation.methods) {
                    const testMethods = Object.keys(testData.validation.methods);
                    const hasSelectedMethod = testMethods.some(method => scope.methods.includes(method));
                    
                    if (!hasSelectedMethod) {
                        return false; // Test doesn't use any of the selected methods
                    }
                } else {
                    // No validation methods defined for test, exclude it
                    return false;
                }
            }

            // Check group assignment
            if (scope.groups && scope.groups.length > 0) {
                if (testData.validation && testData.validation.group) {
                    if (!scope.groups.includes(testData.validation.group)) {
                        return false; // Test is assigned to a group that's not selected
                    }
                }
                // If no group assignment, include it (default behavior)
            }

            return true; // Test passed all filters
        });
    }

    /**
     * Run filtered tests for validation data (workload or item)
     * 
     * This method provides centralized test execution logic that works with both
     * workload and item test structures. Results are written directly to test case
     * objects by validators.
     * 
     * Responsibilities:
     * - Filter tests based on scope (methods, teams)
     * - Load manifest and metadata
     * - Execute validation engine on filtered tests
     * - Results automatically written to testCase objects by validators
     * - Error handling and logging
     * 
     * @param {Object} tests - Validation data with testCases structure
     * @param {Object} scope - Validation scope with filtering criteria
     * @param {Object} options - Execution options
     * @param {string} options.type - Type of validation: 'workload' or 'item'
     * @param {string} options.name - Name for logging (workload name or item name)
     * @param {string} options.logPrefix - Prefix for log messages (default: '')
     * @returns {Promise<Object>} Result object with success status and statistics
     * 
     * @example
     * // Run workload validation
     * await this.runFilteredTests(workloadValidation, scope, {
     *   type: 'workload',
     *   name: 'MyWorkload',
     *   logPrefix: ''
     * });
     * 
     * @example
     * // Run item validation
     * await this.runFilteredTests(itemValidation, scope, {
     *   type: 'item',
     *   name: 'MyItem',
     *   logPrefix: '  '
     * });
     */
    async runFilteredTests(tests, scope, options) {        
        
        try {
            let candidateTests;
            
            // If targeting a specific test, we want to consider ALL tests, not just pending ones
            if (scope.testId) {
                candidateTests = this.validationEngine.extractTestCasesFromValidation(tests);
                this.logInfo(`Targeting specific test ${scope.testId} - checking all ${candidateTests.length} tests`, options.logPrefix);
            } else {
                // Get tests to run (default behavior: only pending tests)
                const testsToRun = this.validationEngine.getTestsToRunStats(tests);
                candidateTests = testsToRun.tests;
                this.logInfo(`Found ${testsToRun.pending} pending ${options.type} tests`, options.logPrefix);
            }

            // Filter tests based on scope
            const filteredTests = this.filterTestsByScope(candidateTests, tests, scope);
            this.logInfo(`Selected ${filteredTests.length} tests to run`, options.logPrefix);

            // Check if there are tests to run
            if (filteredTests.length === 0) {
                this.logWarning(`No tests selected to run for ${options.type} "${options.name}"`, options.logPrefix);
                return {
                    success: true,
                    testsRun: 0,
                    message: 'No tests selected'
                };
            }

            // Load manifest and metadata
            const manifest = await this.context.getManifest();
            if (!manifest) {
                throw new Error('No manifest file found');
            }
            const metadata = await this.context.getMetadata();

            // Execute validation engine
            // Results are automatically written to testCase objects by validators
            this.logInfo(`Running validation engine for ${options.type} "${options.name}"...`, options.logPrefix);
            await this.validationEngine.runValidation(this.context, filteredTests, options);

            this.logSuccess(`${options.type} "${options.name}" validation completed`, options.logPrefix);

            return {
                success: true,
                testsRun: filteredTests.length,
                message: 'Validation completed successfully'
            };

        } catch (error) {
            this.logError(`${options.type} "${options.name}" validation failed: ${error.message}`, error, options.logPrefix);
            return {
                success: false,
                testsRun: 0,
                error: error.message,
                message: 'Validation failed'
            };
        }
    }

    /**
     * Step 2.4: Run validations
     */
    async runValidations(scope) {
        try {
            await this.runValidationsWorkload(scope);
            await this.runValidationsItems(scope);
        } catch (error) {
            console.log(chalk.red('❌ Validation execution failed'));
            logger.error(chalk.red(`❌ Critical error in validation workflow: ${error.message}`));
            logger.error(error.stack);
        }
    }

    async runValidationsWorkload(scope) {
        // ========== WORKLOAD VALIDATION ==========
        this.logStep(`📦`, `Validating Workload...`);

        const workloadTests = await this.context.getWorkloadTests();
        const metadata = await this.context.getMetadata();
        const workloadName = metadata.workloadName || 'Unknown';

        // Run filtered tests using shared method
        // Results are written directly to testCase objects by validators
        await this.runFilteredTests(workloadTests, scope, {
            type: 'Workload',
            name: workloadName,
            logPrefix: '',
            skipPassedTests: this.options.skipPassedTests != undefined ? this.options.skipPassedTests : true,
            skipInteractiveTests: this.options.skipInteractiveTests != undefined ? this.options.skipInteractiveTests : false,
        });

        // Save updated workload test results
        await this.context.saveWorkloadTests();
    }

    async runValidationsItems(scope) {
        this.logStep('📋', 'Validating Items...');

        // Load all item tests as a dictionary (itemName -> itemValidation)
        const itemsWithTests = await this.context.getAllItemTests();
        const itemNames = Object.keys(itemsWithTests);

        if (itemNames.length === 0) {
            this.logWarning(`⚠️  No item validation files found`);
        } else {
            for (let i = 0; i < itemNames.length; i++) {
                const itemName = itemNames[i];
                const itemTests = itemsWithTests[itemName];

                const logPrefix = "  "
                this.logStep(`📋`, `Item ${i + 1}/${itemNames.length}: ${itemName}`, logPrefix);
                this.logInfo(`─`.repeat(60), logPrefix);

                try {
                    // Run filtered tests using shared method
                    // Results are written directly to testCase objects by validators
                    await this.runFilteredTests(itemTests, scope, {
                        type: 'Item',
                        name: itemName,
                        logPrefix: logPrefix,
                        skipPassedTests: this.options.skipPassedTests != undefined ? this.options.skipPassedTests : true,
                        skipInteractiveTests: this.options.skipInteractiveTests != undefined ? this.options.skipInteractiveTests : false,
                    });

                    // Save updated item test results
                    await this.context.saveItemTests(itemName);

                } catch (itemError) {
                    this.logError(`Item "${itemName}" validation failed: ${itemError.message}`, itemError, logPrefix);
                    // Continue with next item
                }
            }

            await this.context.saveAllItemTests();
            this.logSuccess('\n✅ All item validations completed');
        }
    }

    /**
     * Step 2.5: Handle results
     */
    async handleResults() {

        // Step 1: save the Validation State
        const metadata = await this.updateValidationStatus();

        // Step 2: generate the Reports
        await this.generateReports();

        // Step 3: update the Metadata Status
        await this.updateMetadata();

        // STEP 4: show validation results
        await this.printValidationStatus()

        this.logSuccess(`Validation workflow complete!`);
    }

}

module.exports = ValidationTaskTest;
