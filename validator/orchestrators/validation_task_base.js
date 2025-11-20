/**
 * ValidationTaskBase
 * 
 * Abstract base class providing shared functionality for all validation tasks.
 * Implements common patterns for option validation, context management, logging,
 * report generation, and test result analysis.
 * 
 * Validation Tasks:
 * - ValidationTaskValidate: Execute automated and interactive validation tests
 * - ValidationTaskApprove: Approve workload for publication (with conditions)
 * - ValidationTaskReject: Reject workload with detailed reasons
 * - ValidationTaskStatus: Display current validation status and test results
 * - ValidationTaskReport: Generate comprehensive validation reports (MD, HTML, PDF)
 * 
 * Shared Services:
 * - ValidationStore: Storage operations (local files, etc.)
 * - ManifestDownloader: Download manifests from Fabric API
 * - ValidationEngine: Execute validators and calculate statistics
 * - ReportGenerator: Generate markdown, HTML, and PDF reports
 * 
 * Key Responsibilities:
 * - Validate task options (validationId, workloadName, stage)
 * - Initialize ValidationContext for file operations
 * - Provide consistent logging (info, success, warning, error)
 * - Generate reports from test results
 * - Analyze test results for critical issues and action items
 * - Print test summaries and statistics
 * 
 * @abstract
 * @example
 * // Subclass implementation
 * class ValidationTaskCustom extends ValidationTaskBase {
 *   getTaskName() { return 'Custom Validation Task'; }
 *   
 *   async execute() {
 *     this.logStep('Starting custom validation');
 *     const metadata = await this.context.getMetadata();
 *     // Custom logic here
 *     this.logSuccess('Custom validation complete');
 *   }
 * }
 */

const chalk = require('chalk');
const path = require('path');
const fs = require('fs').promises;
const inquirer = require('inquirer');
const ValidationContext = require('./validation_context');
const { ValidationStoreFactory } = require('../metadata');
const { ManifestDownloader } = require('../downloaders');
// Import directly from source files to avoid circular dependency
const ValidationEngine = require('./validation_engine');
const { ImageValidator, ImagesValidator, ManifestImageAssetsValidator, ManifestValidator, LinkValidator, ManualValidator, AttestationValidator, UXValidator, TestStatus } = require('../validators');
const { ReportGenerator } = require('../report');
const ValidationStatus = require('./validation_status');
const logger = require('../utils/logger');

class ValidationTaskBase {
    /**
     * Create a new ValidationTaskBase instance
     * @param {Object} options - Task options (validationId, workloadName, stage, etc.)
     */
    constructor(taskName, options = {}) {
        this.context = null; // ValidationContext - will be set during validateOptions
        this.options = options;
        this.taskName = taskName;

        // Initialize components
        this.validationStoreFactory = new ValidationStoreFactory();
        this.metadataHandler = null; // Will be set during initialization
        this.manifestDownloader = new ManifestDownloader();
        this.validationEngine = new ValidationEngine();
        this.validationEngine.registerValidator(new ManifestValidator());
        this.validationEngine.registerValidator(new ImageValidator());
        this.validationEngine.registerValidator(new ImagesValidator());
        this.validationEngine.registerValidator(new ManifestImageAssetsValidator());
        this.validationEngine.registerValidator(new LinkValidator());
        this.validationEngine.registerValidator(new ManualValidator());
        this.validationEngine.registerValidator(new AttestationValidator());
        this.validationEngine.registerValidator(new UXValidator());

        this.reportGenerator = new ReportGenerator();

    }

    /**
     * Execute the task (must be implemented by subclasses)
     * @abstract
     * @returns {Promise<void>}
     * @throws {Error} If not implemented by subclass
     */
    async execute() {
        throw new Error('execute() must be implemented by subclass');
    }

    /**
     * Validate required command-line options and initialize ValidationContext
     * Supports three modes: --validationId, --workload, or --resume
     * 
     * @returns {Promise<void>}
     * @throws {Error} If no valid options provided
     */
    async validateOptions() {        
        this.logStep('📝', 'Validating input...');
        if(!this.options.validationId && !this.options.workload && !this.options.resume) {
            throw new Error('Please provide --validationId, --workload, or --resume');
        }

        // Try to find existing validation - pass options directly with factory
        try {
            const optionsWithFactory = { ...this.options, storeFactory: this.validationStoreFactory };
            this.context = await ValidationContext.load(optionsWithFactory);
        } catch (error) {
            // If load fails, context will be null and will be created later in loadValidationMetadata
            this.logInfo(`No existing validation context found: ${error.message}`);
            this.context = null;
        }
    }

    /**
     * Get human-readable task name for display
     * @returns {string} Task name
     */
    getTaskName() {
        return this.taskName;
    }

    /**
     * Run the task with error handling
     */
    async run() {
        try {
            console.log(chalk.cyan.bold(`\n╔════════════════════════════════════════════════════════════╗`));
            console.log(chalk.cyan.bold(`║  ${this.getTaskName().padEnd(57)} ║`));
            console.log(chalk.cyan.bold(`╚════════════════════════════════════════════════════════════╝\n`));

            // Step 1: Validate options
            await this.validateOptions();

            // Step 2: Load Validation metadata
            await this.loadValidationMetadata();
            
            // Step 3: Initialize test cases if needed
            await this.initializeTestCases();
            
            // Step 4: Load validation state
            await this.loadValidationState();

            // Execute the task
            await this.execute();

            console.log(chalk.green.bold(`\n✅ ${this.getTaskName()} completed successfully!\n`));

        } catch (error) {
            console.error(chalk.red.bold(`\n❌ ${this.getTaskName()} failed:`), error.message);
            logger.error(`❌ ${this.getTaskName()} failed: ${error.message}`);
            logger.error(error.stack);
            throw error;
        }
    }

    /**
     * Step 2: Load Validation metadata
     */
    async loadValidationMetadata() {
        this.logStep('🔍', 'Loading validation metadata...');

        // Initialize metadata handler
        if (!this.metadataHandler) {
            this.metadataHandler = await this.validationStoreFactory.create();
        }

        //try finding the metadata locally
        // Pass metadataHandler to avoid double initialization
        const loadOptions = { ...this.options, metadataHandler: this.metadataHandler };
        this.context = await ValidationContext.load(loadOptions);
        var metadata = null;
        if(this.context){
            metadata = await this.context.getMetadata();
        }

        // If no metadata found, try to load from metadata handler
        if (!this.context || !metadata) {
            this.logStep('📥', `Loading metadata for validation ${this.options.validationId}...`);
            if(!this.options.validationId) {
                throw new Error('No validation ID provided to load metadata');
            }
            
            // Try to get metadata from handler 
            metadata = await this.metadataHandler.getById(this.options.validationId);
            
            if(!metadata){
                throw new Error(`Failed to retrieve metadata for validation ${this.options.validationId}`);
            }

            // Initialize validation object with IN_PROGRESS status
            if (!metadata.validation) {
                metadata.validation = {};
            }
            metadata.validation.status = ValidationStatus.IN_PROGRESS;
            
            // Set metadata on context (initialize context before using it)
            this.context = await ValidationContext.load(metadata)
            this.context.setMetadata(metadata)

            // Ask for predecessor validation ID (for linking validation tasks)
            await this._checkForSuccessor(metadata);

            // Save metadata
            await this.context.saveMetadata(metadata);
        }
    }

    async _checkForSuccessor(metadata) {
        this.logStep('🔗', 'Linking validation tasks...');
        
        // Debug: Check if metadataHandler is properly initialized
        if (!this.metadataHandler) {
            this.logError('❌', 'metadataHandler is not initialized when trying to find predecessor');
            throw new Error('metadataHandler not initialized');
        }

        // Check if predecessorValidationId was provided via CLI
        let predecessorId = this.options.predecessorValidationId;
        
        if (!predecessorId) {
            let suggestedPredecessorId = null;
            let defaultValue = '';
            let promptMessage = 'Is there a predecessor validation task? Enter Validation ID (or press Enter to skip):';
            
            try {
                // Use the store to find the latest validation ID, excluding the current one
                suggestedPredecessorId = await this.metadataHandler.findLatestValidationId(
                    metadata.workloadName, 
                    metadata.stage, 
                    metadata.validationId
                );
                
                // If we found a suggestion, update the prompt and default
                if (suggestedPredecessorId) {
                    defaultValue = suggestedPredecessorId;
                    promptMessage = `Is there a predecessor validation task? Enter Validation ID (default: ${suggestedPredecessorId}):`;
                    this.logInfo(`   💡 Found previous validation #${suggestedPredecessorId} for ${metadata.workloadName} (${metadata.stage})`);
                }
                
            } catch (error) {
                this.logError('Failed to find latest validation ID', error);
            }
            
            // Prompt the user with the suggestion as default
            const predecessorAnswer = await inquirer.prompt([
                {
                    type: 'input',
                    name: 'predecessorValidationId',
                    message: promptMessage,
                    default: defaultValue,
                    validate: (input) => {
                        if (!input || input.trim() === '') {
                            return true; // Allow empty (no predecessor)
                        }
                        // Validate it's a number
                        if (!/^\d+$/.test(input.trim())) {
                            return 'Please enter a valid Validation ID (numbers only) or press Enter to skip';
                        }
                        // Don't allow linking to itself
                        if (input.trim() === metadata.validationId) {
                            return 'Cannot link to the same validation ID';
                        }
                        return true;
                    }
                }
            ]);
            predecessorId = predecessorAnswer.predecessorValidationId;
        } else {
            this.logInfo(`Using CLI-provided predecessor validation ID: #${predecessorId}`);
        }

        // Store predecessor if provided and add successor relation
        if (predecessorId && predecessorId.trim() !== '') {
            const trimmedPredecessorId = predecessorId.trim();
            metadata.predecessorValidationId = trimmedPredecessorId;

            // Add successor relation using generic metadata handler method
            try {
                await this.metadataHandler.addValidationPredecessor(
                    metadata.validationId,
                    trimmedPredecessorId
                );
                this.logSuccess(`Linked to predecessor validation: #${trimmedPredecessorId}`);
            } catch (relationError) {
                try {
                    logger.warn(`⚠️ Failed to create validation relation: ${relationError.message}`);
                } catch (loggerError) {
                    // Logger not initialized properly - continue with console only
                }
                this.logSuccess(`Stored predecessor reference: #${trimmedPredecessorId}`);
            }
            
            // Ask if user wants to copy test files from predecessor
            const copyAnswer = await inquirer.prompt([
                {
                    type: 'confirm',
                    name: 'copyTests',
                    message: `Do you want to copy test results from predecessor validation #${trimmedPredecessorId} to start with?`,
                    default: true
                }
            ]);

            if (copyAnswer.copyTests) {
                await this.context.copyTestsFromPredecessor(trimmedPredecessorId);
            }
           
        } else {
            this.logInfo('No presuccessor task linked');
        }
    }

    /**
     * Step 3: Initialize test cases if needed
     */
    async initializeTestCases() {
        this.logStep('📋', 'Initializing test cases...');
        
        const metadata = await this.context.getMetadata();
        const predecessorId = metadata.predecessorValidationId;
        
        // Check if workload test file exists
        const workloadTestPath = this.context._getWorkloadTestFilePath();
        const workloadTestExists = await this._fileExists(workloadTestPath);
        
        if (!workloadTestExists) {
            if (predecessorId) {
                // Ask if user wants to copy test cases from predecessor
                const copyAnswer = await inquirer.prompt([
                    {
                        type: 'confirm',
                        name: 'copyFromPredecessor',
                        message: `Workload test cases not found. Copy test cases from predecessor validation #${predecessorId}?`,
                        default: true
                    }
                ]);
                
                if (copyAnswer.copyFromPredecessor) {
                    await this.context.copyTestsFromPredecessor(predecessorId);
                }
                // If user chooses not to copy, let validation engine create test cases
                // when it discovers items from the manifest
            } else {
                // No predecessor, let validation engine create test cases
                // when it discovers items from the manifest
                this.logInfo('Test cases will be created during validation when items are discovered from manifest');
            }
        }
    }

    /**
     * Step 4: Initialize validation state
     */
    async loadValidationState() {
        this.logStep('🔄', 'Calculating validation state...');
        try {    
            const summary = await this.validationEngine.getTestStatistics(this.context);
            this.context.testSummary = summary;
            this.logSuccess(
                `Loaded existing validation: ${summary.completedTests}/${summary.totalTests} tests completed (${Math.round((summary.completedTests / summary.totalTests) * 100)}%)`
            )
        } catch (error) {
            this.logError('State initialization failed', error);
            throw error;
        }
    }

    /**
     * Helper method to check if file exists
     * @param {string} filePath - Path to check
     * @returns {Promise<boolean>} True if file exists
     * @private
     */
    async _fileExists(filePath) {
        try {
            const fs = require('fs').promises;
            await fs.access(filePath);
            return true;
        } catch {
            return false;
        }
    }


    /**
     * Log a major step in task execution
     * @param {string} step - Step emoji or identifier
     * @param {string} message - Message to log
     * @param {string} additional - Additional prefix (default: '')
     * @param {boolean} newline - Whether to add newline at the end (default: false)
     */
    logStep(step, message, additional='', newline=false) {
        const output = `\n${additional}${step} ${message}${newline ? '\n' : ''}`;
        console.log(chalk.cyan(output));
        try {
            logger.debug(`${additional}${step} ${message}`);
        } catch (error) {
            // Logger not initialized properly - continue with console only
        }
    }

    /**
     * Log a success message
     * @param {string} message - Message to log
     * @param {string} additional - Additional prefix (default: '')
     * @param {boolean} newline - Whether to add newline at the end (default: false)
     */
    logSuccess(message, additional='', newline=false) {
        // Skip logging if message is empty or undefined
        if (!message || message.trim() === '') {
            return;
        }
        const output = `${additional}   ✅ ${message}${newline ? '\n' : ''}`;
        console.log(chalk.green(output));
        try {
            logger.debug(`${additional}   ✅ ${message}`);
        } catch (error) {
            // Logger not initialized properly - continue with console only
        }
    }

    /**
     * Log a warning message
     * @param {string} message - Message to log
     * @param {string} additional - Additional prefix (default: '')
     * @param {boolean} newline - Whether to add newline at the end (default: false)
     */
    logWarning(message, additional='', newline=false) {
        // Skip logging if message is empty or undefined
        if (!message || message.trim() === '') {
            return;
        }
        const output = `${additional}   ⚠️  ${message}${newline ? '\n' : ''}`;
        console.log(chalk.yellow(output));
        try {
            logger.debug(`${additional}   ⚠️  ${message}`);
        } catch (error) {
            // Logger not initialized properly - continue with console only
        }
    }

    /**
     * Log an error message with optional stack trace (when DEBUG=true)
     * @param {string} message - Error message to log
     * @param {Error} error - Error object (optional)
     * @param {string} additional - Additional prefix (default: '')
     * @param {boolean} newline - Whether to add newline at the end (default: false)
     */
    logError(message, error, additional='', newline=false) {
        const output = `${additional}   ❌ ${message}${newline ? '\n' : ''}`;
        console.log(chalk.red(output));
        try {
            logger.debug(`${additional}   ❌ ${message}`);
        } catch (loggerError) {
            // Logger not initialized properly - continue with console only
        }
        if (error && process.env.DEBUG) {
            console.error(error.stack);
        }
    }

    /**
     * Log an informational message
     * @param {string} message - Message to log
     * @param {string} additional - Additional prefix (default: '')
     * @param {boolean} newline - Whether to add newline at the end (default: false)
     */
    logInfo(message, additional='', newline=false) {
        // Skip logging if message is empty or undefined
        if (!message || message.trim() === '') {
            return;
        }
        const output = `${additional}   ${message}${newline ? '\n' : ''}`;
        console.log(chalk.white(output));
        try {
            logger.debug(`${additional}   ${message}`);
        } catch (error) {
            // Logger not initialized properly - continue with console only
        }
    }

    async generateReports() {
        const Spinner = require('../utils/spinner');
        const path = require('path');
        
        // Start spinner for report generation
        const spinner = new Spinner('📄 Generating reports...');
        spinner.start();
        
        try {
            // Generate all reports
            const result = await this.reportGenerator.generateReport(this.context);
            
            spinner.succeed('Reports generated successfully!');
            
            // Display links to all generated reports
            console.log('\n📊 Generated Reports:');
            
            if (result.markdown) {
                const markdownPath = path.resolve(result.markdown);
                console.log(`   📄 Markdown: file:///${markdownPath.replace(/\\/g, '/')}`);
            }
            
            if (result.html) {
                const htmlPath = path.resolve(result.html);
                console.log(`   📋 HTML: file:///${htmlPath.replace(/\\/g, '/')}`);
            }
            
            if (result.pdf) {
                const pdfPath = path.resolve(result.pdf);
                console.log(`   📑 PDF: file:///${pdfPath.replace(/\\/g, '/')}`);
            }
            
            console.log('');
            
        } catch (error) {
            spinner.fail('Report generation failed');
            throw error;
        }
    }

    /**
     * Calculate and save validation statistics to metadata
     * This method calculates test statistics and saves them to the metadata file
     * Call this after validation completes to persist results
     * @param {Object} validationData - Optional validation data to merge (status, notes, reason, etc.)
     */
    async updateValidationStatus(validationData = {}) {
        this.logStep(`📊`, `Saving Validation Results...`);

        // Get test statistics from context
        const summary = await this.validationEngine.getTestStatistics(this.context);

        // Save test statistics to metadata.validation.testStatistics
        const metadata = await this.context.getMetadata();
        if (!metadata.validation) {
            metadata.validation = {};
        }
        metadata.validation.testStatistics = summary;
        metadata.validation.status = validationData.status || metadata.validation.status || ValidationStatus.IN_PROGRESS;
        metadata.validation.notes = validationData.notes || metadata.validation.notes;
        metadata.validation.at = validationData.at ? new Date(validationData.at) : new Date();
        metadata.validation.by = validationData.by || metadata.validation.by || this.options.by || 'Certification Team';
        metadata.validation.reason = validationData.reason || metadata.validation.reason;
        metadata.validation.conditions = validationData.conditions || metadata.validation.conditions;
        
        // Exception approval specific fields
        if (validationData.approvedBy) {
            metadata.validation.approvedBy = validationData.approvedBy;
        }
        if (validationData.exceptionReason) {
            metadata.validation.exceptionReason = validationData.exceptionReason;
        }
        if (validationData.exceptions) {
            metadata.validation.exceptions = validationData.exceptions;
        }

        await this.context.saveMetadata();    
        return metadata;  
    }   

    async printValidationStatus(){
        this.logStep('📊', 'Validation statistics:');
        const metadata = await this.context.getMetadata();
        const testStatistics = metadata.validation?.testStatistics || {}

        // Print test statistics with dynamic coloring
        console.log(chalk.white(`   Total Tests: ${testStatistics.totalTests || 0}`));
        console.log(TestStatus.getStatusColor(TestStatus.PASS)(`   Completed: ${testStatistics.completedTests || 0} ${TestStatus.getIcon(TestStatus.PASS)}`));
        console.log(TestStatus.getStatusColor(TestStatus.PASS)(`   Passed: ${testStatistics.passedTests || 0} ${TestStatus.getIcon(TestStatus.PASS)}`));
        console.log(TestStatus.getStatusColor(TestStatus.FAIL)(`   Failed: ${testStatistics.failedTests || 0} ${TestStatus.getIcon(TestStatus.FAIL)}`));
        console.log(TestStatus.getStatusColor(TestStatus.WARNING)(`   Warnings: ${testStatistics.warningTests || 0} ${TestStatus.getIcon(TestStatus.WARNING)}`));
        console.log(TestStatus.getStatusColor(TestStatus.IGNORED)(`   Ignored: ${testStatistics.ignoredTests || 0} ${TestStatus.getIcon(TestStatus.IGNORED)}`));
        console.log(TestStatus.getStatusColor(TestStatus.PENDING)(`   Pending: ${testStatistics.pendingTests || 0} ${TestStatus.getIcon(TestStatus.PENDING)}`));
        console.log(chalk.white(`   Pass Rate: ${testStatistics.passRate || 0}%`));
        console.log(chalk.white(`   Compliance: ${testStatistics.compliancePercentage || 0}%`));
        console.log(chalk.cyan(`   Progress: ${testStatistics.completionPercentage || 0}%`));


        //Step 2: print validation status information
        this.logStep('📊', 'Validation status:');

        // Status with color coding
        const statusColor = ValidationStatus.getStatusColor(metadata.validation?.status);
        console.log(chalk.white(`   Status: ${statusColor(metadata.validation?.status)}`));
        
        // Workload information
        console.log(chalk.white(`   Workload: ${metadata.workloadName || 'Unknown'}`));
        console.log(chalk.white(`   Stage: ${metadata.stage || 'Unknown'}`));
        console.log(chalk.white(`   Validation ID: ${metadata.validationId || 'N/A'}`));

        // Validation information
        console.log(chalk.yellow(`   Validated At: ${new Date(metadata.validation.at).toLocaleString()}`));
        console.log(chalk.white(`   Validated By: ${metadata.validation.by}`));
        if (metadata?.validation?.reason) {
            console.log(chalk.yellow(`   Reject Reason: ${metadata.validation.reason}`));
        }
        if (metadata?.validation?.notes) {
            console.log(chalk.white(`     Notes: ${metadata.validation.notes}`));
        }
    }

    /**
     * Update metadata in the external store
     * Uses the metadata handler to post validation results as comments
     */
    async updateMetadata() {
        this.logStep('📝', 'Updating metadata...');
        
        // Check if updates should be skipped
        if (this.options.skipUpdates) {
            this.logWarning('Skipping metadata update');
            return;
        }
        
        try {
            // Use the metadata handler to update the external store
            await this.metadataHandler.addValidationStatus(this.context);
            this.logSuccess('Metadata updated successfully');
        } catch (error) {
            this.logError(`Failed to update metadata: ${error.message}`, error);
            throw error;
        }
    }

    /**
     * Prompt user if they want to update Metadata and handle the update
     * @param {Object} metadata - Current metadata object
     */
    async promptAndUpdateMetadata(metadata) {
        this.logStep('❓', `Updating Metadata for Validation #${metadata.validationId}`);
        if(this.options.skipUpdates) {
            this.logWarning(`Skipping Metadata status update`);
            return;
        } 
        
        const answer = await inquirer.prompt([
            {
                type: 'confirm',
                name: 'updateMetadata',
                message: `Do you want to post this status to Metadata for Validation #${metadata.validationId}?`,
                default: true
            }
        ]);

        if (answer.updateMetadata) {
            try {
                await this.updateMetadata();
                this.logSuccess('Metadata update completed successfully.');
            } catch (error) {
                this.logError('❌', `Failed to update Metadata: ${error.message}`);
            }
        } else {
            this.logStep('ℹ️', 'Skipping Metadata update as per user choice.');
        }
    }

}

module.exports = ValidationTaskBase;
