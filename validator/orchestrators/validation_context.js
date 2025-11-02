
/**
 * ValidationContext
 * 
 * Central data management and coordination class for Microsoft Fabric workload validation.
 * Manages validation state, file operations, metadata, and test results across the entire
 * validation lifecycle.
 * 
 * Key Responsibilities:
 * - Validation identification (Validation ID, workload name, stage)
 * - File path management and directory structure
 * - Metadata management (workloadName, stage, owner, contact, validation status, etc.)
 * - Test results storage (workload-level and item-level tests)
 * - Report generation paths and file naming conventions
 * - Lazy loading of manifest and test data
 * 
 * Metadata Structure:
 * {
 *   workloadName: string,
 *   workloadId: string,
 *   stage: string,
 *   validationId: string,
 *   owner: string,
 *   contact: string,
 *   validation: {
 *     status: TestStatus.APPROVED | TestStatus.CONDITIONAL_APPROVED | TestStatus.REJECTED | TestStatus.IN_PROGRESS,
 *     testStatistics: { totalTests, completedTests, passedTests, failedTests, warningTests, pendingTests, passRate, compliancePercentage, completionPercentage, workload: {...}, items: {...} },
 *     rejected: { reason, date, criticalIssues, actionItems },
 *     approved: { date, conditions, criticalIssues, actionItems },
 *     criticalIssues: [...],
 *     actionItems: [...],
 *     conditions: [...]
 *   }
 * }
 * 
 * @example
 * // Create context for a validation
 * const context = new ValidationContext('1817519', 'Publisher.Workload', 'Preview');
 * 
 * // Load metadata
 * await context.loadMetadata();
 * const metadata = context.getMetadata();
 * 
 * // Update validation status
 * context.setValidationStatus('VALIDATED - ACCEPTED');
 * await context.saveMetadata();
 * 
 * // Access file paths
 * const manifestPath = context.getManifestPath();
 * const reportPath = context.getReportPathMarkdown();
 */

const fs = require('fs').promises;
const path = require('path');
const chalk = require('chalk');
const ValidationStatus = require('./validation_status');
const config = require('../config');
const logger = require('../utils/logger');


class ValidationContext {
    

    /**
     * Create a ValidationContext object
     * @param {string} validationId - Azure DevOps work item ID (e.g., "1817519")
     * @param {string} workloadName - Workload name in Publisher.Product format (e.g., "Publisher.Workload")
     * @param {string} stage - ValidationStage.
     */
    constructor(validationId, workloadName, stage) {
        // Validation identification
        this._validationId = validationId;
        this._workloadName = workloadName;
        this._stage = stage;
        // Cache the validation directory path
        this._validationDir = null;
        // Validation data (loaded on demand)
        this._metadata = null;
        this._manifest = null;
        this._workloadTests = null;
        this._itemTests = null; // Dictionary: itemName -> itemTest (null = not loaded yet)
        this._validationState = null;
        
        // Initialize logger for this validation context
        this._initializeLogger();
    }

    /**
     * Initialize logger for this validation context
     * @private
     */
    _initializeLogger() {
        try {
            // Build the validation directory path manually to avoid dependency issues
            const projectDir = ValidationContext._getProjectDirectory();
            const validationDir = path.join(projectDir, 'Results', this._workloadName, this._stage, this._validationId);
            
            const validationLogger = logger.initialize(validationDir, this._validationId);
            logger.setDefault(validationLogger);
            
            // Log validation context initialization
            logger.info(`ValidationContext initialized for ${this._workloadName} (${this._stage}) - Validation #${this._validationId}`);
        } catch (error) {
            console.warn('Failed to initialize logger:', error.message);
            console.warn('Continuing with console logging only');
        }
    }

    /**
     * Get the current logger instance
     * @returns {winston.Logger} Logger instance
     */
    getLogger() {
        return logger.getLogger();
    }

    // ==================== STATIC DIRECTORY METHODS ====================
    
    /**
     * Get project root directory
     * @returns {string} Project root directory
     */
    static _getProjectDirectory() {
        return path.join(__dirname, '..', '..'); // From orchestrators to project root
    }

    /**
     * Get Results directory
     * @returns {string} Results directory path
     */
    static _getResultsDirectory() {
        return path.join(ValidationContext._getProjectDirectory(), config.paths.resultsDir);
    }

    /**
     * Get validator directory
     * @returns {string} Validator directory path
     */
    static _getValidatorDirectory() {
        return path.join(ValidationContext._getProjectDirectory(), 'validator');
    }

    /**
     * Get specification directory
     * @returns {string} Specification directory path
     */
    static _getSpecificationDirectory() {
        return path.join(ValidationContext._getProjectDirectory(), "specifications");
    }

    /**
     * Get testcase directory
     * @returns {string} Testcase directory path
     */
    static _getTestcaseDirectory() {
        return path.join(ValidationContext._getSpecificationDirectory(), 'testcases');
    }


    /**
     * Get templates directory
     * @returns {string} Templates directory path
     */
    static _getTemplatesDirectory() {
        return path.join(ValidationContext._getSpecificationDirectory(), 'templates');
    }

    // ==================== INSTANCE DIRECTORY METHODS ====================

    /**
     * Get the validation directory path for this validation (relative)
     * @returns {string} Relative path to validation directory
     */
    _getValidationDirectory() {
        if (!this._validationDir) {
            this._validationDir = path.join(ValidationContext._getResultsDirectory(), 
            this.workloadName, this.stage, this.validationId);
        }
        return this._validationDir;
    }

    // ==================== METADATA METHODS ====================
    
    /**
     * Get metadata filename for workload
     * @param {string} workloadName - Workload name
     * @returns {string} Metadata filename
     */
    static _getMetadataFilename(workloadName) {
        return `${workloadName}_Metadata.json`;
    }

    /**
     * Get metadata file path
     * @returns {string} Path to metadata file
     */
    _getMetadataFilePath() {
        const filename = ValidationContext._getMetadataFilename(this._workloadName);
        return path.join(this._getValidationDirectory(), filename);
    }

    /**
     * Load metadata for this validation
     * @returns {Promise<Object|null>} Metadata object or null
     */
    async getMetadata() {
        if(!this._metadata){
            const metadataFilePath = this._getMetadataFilePath();
            console.log(`📂 Loading metadata state from: ${metadataFilePath}`);
            if (!metadataFilePath) {
                return null;
            }
            try {
                const metadataContent = await fs.readFile(metadataFilePath, 'utf8');
                this._metadata = JSON.parse(metadataContent);
            } catch (error) {
                logger.error(`Failed to load metadata from ${metadataFilePath}:`, error.message);
                return null;
            }
        }
        return this._metadata;
    }

    setMetadata(metadata){
        this._metadata = metadata;
    }

    /**
     * Save metadata for this validation
     * @param {Object} metadata - Metadata to save
     */
    async saveMetadata() {
        const metadataFilePath = this._getMetadataFilePath();
        logger.info(`💾 Saving metadata to: ${metadataFilePath}`);
        await this._saveJsonFile(metadataFilePath, this._metadata);
        logger.info(`✅ Metadata saved successfully`);
    }


    // ==================== MANIFEST METHODS ====================
    
    /**
     * Get manifest filename for workload
     * @param {string} workloadName - Workload name
     * @returns {string} Manifest filename
     */
    static _getManifestFilename(workloadName) {
        return `${workloadName}_Manifest.json`;
    }

    /**
     * Get manifest file path
     * @returns {string} Path to manifest file
     */
    _getManifestFilePath() {
        const filename = ValidationContext._getManifestFilename(this._workloadName);
        return path.join(this._getValidationDirectory(), filename);
    }


    /**
     * Load manifest for this validation
     * @returns {Promise<Object|null>} Manifest object or null
     */
    async getManifest() {
        if(!this._manifest){            
            const manifestFilePath = this._getManifestFilePath();
            logger.debug(`📂 Loading manifest state from: ${manifestFilePath}`);
            if (!manifestFilePath) {
                return null;
            }
            try {
                const manifestContent = await fs.readFile(manifestFilePath, 'utf8');
                this._manifest =  JSON.parse(manifestContent);
            } catch (error) {
                logger.error(`Failed to load manifest from ${manifestFilePath}:`, error.message);
                return null;
            }
        }
        return this._manifest;
    }

    setManifest(manifest){
        this._manifest = manifest;
    }

    /**
     * Save manifest for this validation
     * @param {Object} manifest - Manifest to save
     */
    async saveManifest() {
        const manifestFilePath = this._getManifestFilePath();
        logger.info(`💾 Saving manifest to: ${manifestFilePath}`);
        await this._saveJsonFile(manifestFilePath, this._manifest);
        logger.info(`✅ Manifest saved successfully`);
    }

    // ==================== WORKLOAD TEST METHODS ====================
    
    /**
     * Get workload test filename for workload
     * @param {string} workloadName - Workload name
     * @returns {string} Workload test filename
     */
    static _getWorkloadTestFilename(workloadName) {
        return `${workloadName}_Workload_Tests.json`;
    }

    /**
     * Get workload test file path
     * @returns {string} Path to workload test file
     */
    _getWorkloadTestFilePath() {
        const filename = ValidationContext._getWorkloadTestFilename(this._workloadName);
        return path.join(this._getValidationDirectory(), filename);
    }

    /**
     * Load workload test for this validation
     * @returns {Promise<Object|null>} Workload test object or null
     */
    async getWorkloadTests() {
        if(!this._workloadTests) {
            const workloadTestFilePath = this._getWorkloadTestFilePath();
            logger.debug(`📂 Loading workload test state from: ${workloadTestFilePath}`);
            if (!workloadTestFilePath) {
                return null;
            }
            try {
                const workloadTestContent = await fs.readFile(workloadTestFilePath, 'utf8');
                this._workloadTests = JSON.parse(workloadTestContent);
            } catch (error) {
                logger.error(`Failed to load workload test from ${workloadTestFilePath}:`, error.message);
                return null;
            }
        }
        return this._workloadTests
    }

    setWorkloadTests(workloadTests) {
        this._workloadTests = workloadTests;
    }

    /**
     * Save workload test for this validation
     * @param {Object} workloadTest - Workload test to save
     */
    async saveWorkloadTests() {
        const workloadTestFilePath = this._getWorkloadTestFilePath();
        logger.info(`💾 Saving workload tests to: ${workloadTestFilePath}`);
        await this._saveJsonFile(workloadTestFilePath, this._workloadTests);
        logger.info(`✅ Workload tests saved successfully`);
    }

    // ==================== ITEM TEST METHODS ====================
    
    /**
     * Get item test filename for item
     * @param {string} itemName - Item name
     * @returns {string} Item test filename
     */
    static _getItemTestsFilename(itemName) {
        return `${itemName}_Item_Tests.json`;
    }

    /**
     * Extract item name from item tests filename
     * @param {string} filename - Item tests filename
     * @returns {string} Item name
     */
    static _extractItemNameFromTestsFilename(filename) {
        if (filename.endsWith('_Item_Tests.json')) {
            return filename.replace('_Item_Tests.json', '');
        }
        return filename;
    }

    /**
     * Get item test file path
     * @param {string} itemName - Item name
     * @returns {string} Path to item test file
     */
    _getItemTestsFilePath(itemName) {
        const filename = ValidationContext._getItemTestsFilename(itemName);
        return path.join(this._getValidationDirectory(), filename);
    }

    /**
     * Get all item test file paths
     * @returns {Array<string>} Array of item test file paths
     */
    _getAllItemTestsFilePaths() {
        try {
            const files = require('fs').readdirSync(this._getValidationDirectory());
            const filenames = files.filter(f => f.endsWith('_Tests.json') && !f.endsWith('_Workload_Tests.json'));
            return filenames.map(f => path.join(this._getValidationDirectory(), f));
        } catch (error) {
            return [];
        }
    }

    /**
     * Load item test for specific item
     * @param {string} itemName - Item name
     * @returns {Promise<Object|null>} Item test object or null
     */
    async getItemTests(itemName) {
        // Initialize dictionary if not yet loaded
        if (!this._itemTests) {
            this._itemTests = {};
        }
        
        // Check if already loaded in dictionary
        if (this._itemTests[itemName]) {
            return this._itemTests[itemName];
        }
        
        const itemTestFilePath = this._getItemTestsFilePath(itemName);
        logger.debug(`📂 Loading item test state from: ${itemTestFilePath}`);
        if (!itemTestFilePath) {
            return null;
        }
        try {
            const itemTestContent = await fs.readFile(itemTestFilePath, 'utf8');
            const itemTest = JSON.parse(itemTestContent);
            // Cache in dictionary
            this._itemTests[itemName] = itemTest;
            return itemTest;
        } catch (error) {
            logger.error(`Failed to load item test from ${itemTestFilePath}:`, error.message);
            return null;
        }
    }

    /**
     * Get all item tests as a dictionary
     * @returns {Promise<Object>} Dictionary of itemName -> itemTest
     */
    async getAllItemTests() {
        // Check if not yet loaded (null = never loaded)
        if(!this._itemTests) {
            this._itemTests = {};
            const itemTestFiles = this._getAllItemTestsFilePaths();
            for (const filePath of itemTestFiles) {
                // Extract filename from full path
                const filename = path.basename(filePath);
                const itemName = filename.replace('_Item_Tests.json', '');
                // getItemTests will cache it in the dictionary
                const itemTests = await this.getItemTests(itemName);
                this._itemTests[itemName] = itemTests;
            }
        }
        return this._itemTests;
    }

    /**
     * Get item test names (keys of the dictionary)
     * @returns {Array<string>} Array of item names
     */
    getItemTestNames() {
        return this._itemTests ? Object.keys(this._itemTests) : [];
    }

    /**
     * Check if item test is loaded
     * @param {string} itemName - Item name
     * @returns {boolean} True if loaded
     */
    hasItemTests(itemName) {
        return this._itemTests && this._itemTests.hasOwnProperty(itemName);
    }

    /**
     * Set item test for specific item (updates dictionary)
     * @param {string} itemName - Item name
     * @param {Object} itemTest - Item test object
     */
    setItemTests(itemName, itemTest) {
        // Initialize dictionary if not yet loaded
        if (!this._itemTests) {
            this._itemTests = {};
        }
        this._itemTests[itemName] = itemTest;
    }

    /**
     * Save item test for specific item
     * @param {string} itemName - Item name
     */
    async saveItemTests(itemName) {
        if (!this._itemTests) {
            throw new Error(`Item tests not loaded. Load or set item test for "${itemName}" first.`);
        }
        const itemTest = this._itemTests[itemName];
        if (!itemTest) {
            throw new Error(`Item test for "${itemName}" not found in context. Load or set it first.`);
        }
        const itemTestFilePath = this._getItemTestsFilePath(itemName);
        logger.info(`💾 Saving item tests for "${itemName}" to: ${itemTestFilePath}`);
        await this._saveJsonFile(itemTestFilePath, itemTest);
        logger.info(`✅ Item tests for "${itemName}" saved successfully`);
    }

    /**
     * Save all item tests from the dictionary
     */
    async saveAllItemTests() {
        if (!this._itemTests) {
            logger.info(`ℹ️  No item tests to save - dictionary not loaded`);
            return; // Nothing to save if not loaded
        }
        const itemCount = Object.keys(this._itemTests).length;
        logger.info(`💾 Saving all item tests (${itemCount} items)...`);
        for (const [itemName, itemTest] of Object.entries(this._itemTests)) {
            const itemTestFilePath = this._getItemTestsFilePath(itemName);
            logger.debug(`💾 Saving item tests for "${itemName}" to: ${itemTestFilePath}`);
            await this._saveJsonFile(itemTestFilePath, itemTest);
        }
        logger.info(`✅ All item tests saved successfully (${itemCount} files)`);
    }

    // ==================== TEST CASE TEMPLATE METHODS ====================
    
    /**
     * Get workload test case template filename
     * @returns {string} Workload test case filename
     */
    static _getWorkloadTestCaseTemplateFilename() {
        return 'Testcases_Workload.json';
    }

    /**
     * Get item test case template filename
     * @returns {string} Item test case filename
     */
    static _getItemTestCaseTemplateFilename() {
        return 'Testcases_Item.json';
    }

    /**
     * Load test case template
     * @param {string} testCaseFilename - Test case filename
     * @returns {Promise<Object|null>} Test case template or null
     */
    static async _loadTestCaseTemplate(testCaseFilename) {
        const itemTestFilePath = path.join(ValidationContext._getTestcaseDirectory(), testCaseFilename);
        try {
            const itemTestContent = await fs.readFile(itemTestFilePath, 'utf8');
            return JSON.parse(itemTestContent);
        } catch (error) {
            logger.error(`Failed to load test case template from ${itemTestFilePath}:`, error.message);
            return null;
        }
    }

    /**
     * Load workload test case template
     * @returns {Promise<Object|null>} Workload test case template or null
     */
    static async loadTestCaseTemplateWorkload() {
        return await ValidationContext._loadTestCaseTemplate(ValidationContext._getWorkloadTestCaseTemplateFilename());
    }

    /**
     * Load item test case template
     * @returns {Promise<Object|null>} Item test case template or null
     */
    static async loadTestCaseTemplateItem() {
        return await ValidationContext._loadTestCaseTemplate(ValidationContext._getItemTestCaseTemplateFilename());
    }

    // ==================== EMAIL TEMPLATE METHODS ====================
    
    /**
     * Get in-progress email template filename
     * @returns {string} In-progress email template filename
     */
    static _getEmailTemplateInProgressFilename() {
        return 'EmailTemplate_in_progress.md';
    }

    /**
     * Get approved email template filename
     * @returns {string} Approved email template filename
     */
    static _getEmailTemplateApprovedFilename() {
        return 'EmailTemplate_approve.md';
    }

    /**
     * Get reject email template filename
     * @returns {string} Reject email template filename
     */
    static _getEmailTemplateRejectFilename() {
        return 'EmailTemplate_reject.md';
    }


    async loadEmailTemplateForStatus(status){
        if(ValidationStatus.isApproved(status)){
            return await ValidationContext._loadTemplate(ValidationContext._getEmailTemplateApprovedFilename());
        }
        if (ValidationStatus.isRejected(status)){
            return await ValidationContext._loadTemplate(ValidationContext._getEmailTemplateRejectFilename());
        }
        return await ValidationContext._loadTemplate(ValidationContext._getEmailTemplateInProgressFilename());
    }


    /** 
     * Load template
     * @param {string} templateFilename - Template filename
     * @returns {Promise<Object|null>} Template or null
     */
    static async _loadTemplate(templateFilename) {
        const templateFilepath = path.join(ValidationContext._getTemplatesDirectory(), templateFilename);
        try {
            return await fs.readFile(templateFilepath, 'utf8');
        } catch (error) {
            logger.error(`Failed to load email template from ${templateFilepath}:`, error.message);
            return null;
        }
    }



    // ==================== ITEM TEST METHODS ====================

    static getOriginalAssetsPaths(){
        const baseAssetsDir = path.join(ValidationContext._getSpecificationDirectory(), "originalAssets");
        return {
            base: baseAssetsDir,
            subfolders: [
                path.join(baseAssetsDir, "fabric-workload-development-sample"),
                path.join(baseAssetsDir, "fabric-extensibility-toolkit")
            ]
        };
    }

    /**
     * Get all original assets directories (base + subfolders)
     * @returns {string[]} Array of directory paths to search for original assets
     */
    static getAllOriginalAssetsDirectories() {
        const assetsPaths = ValidationContext.getOriginalAssetsPaths();
        return [assetsPaths.base, ...assetsPaths.subfolders];
    }

    // ==================== Assets METHODS ====================

    async getAssetsDirectory(){
        return path.join(this._getValidationDirectory(), "Assets");
    }

    // ==================== REPORT METHODS ====================

    async getReportsDirectory(){
        return path.join(this._getValidationDirectory(), "Reports");
    }

    async getReportPath(extension){
        const reportsDir = await this.getReportsDirectory();
        const outputFilename = `${this._workloadName}-${this._stage}-Validation_Report.${extension}`;
        return path.join(reportsDir, outputFilename);
    }

    async getReportPathPDF(){
        return this.getReportPath("pdf");
    }

    async getReportPathMarkdown(){
        return this.getReportPath("md");
    }

    async writeReport(extension, content){
        const reportPath = await this.getReportPath(extension);
        const reportsDir = await this.getReportsDirectory();
        logger.info(`💾 Saving ${extension.toUpperCase()} report to: ${reportPath}`);
        await fs.mkdir(reportsDir, { recursive: true });
        await fs.writeFile(reportPath, content);
        logger.info(`✅ ${extension.toUpperCase()} report saved successfully`);
        logger.debug(`📝 Report written to: ${reportPath}`);
        return reportPath;
    }

    /**
     * Copy test files from predecessor validation
     * @param {string} predecessorValidationId - Predecessor Validation ID
     * @returns {Promise<void>}
     */
    async copyTestsFromPredecessor(predecessorValidationId) {
        const chalk = require('chalk');
        
        try {
            console.log(chalk.cyan('📋 Copying test files from predecessor...'));

            // Get current metadata to extract workload and stage info
            const metadata = await this.getMetadata();

            // Try to find predecessor validation directory
            // If current metadata is not available, try to find predecessor by ID only
            const predecessorContext = await ValidationContext.load({
                validationId: predecessorValidationId,
                workloadName: metadata?.workloadName,
                stage: metadata?.stage
            });

            if (!predecessorContext) {
                console.log(chalk.yellow(`⚠️  Could not find predecessor validation directory for Validation #${predecessorValidationId}`));
                return;
            }

            // Get predecessor test files
            const predecessorWorkloadTests = await predecessorContext.getWorkloadTests();
            const predecessorItemTests = await predecessorContext.getAllItemTests();

            if (!predecessorWorkloadTests && (!predecessorItemTests || Object.keys(predecessorItemTests).length === 0)) {
                console.log(chalk.yellow(`⚠️  No test files found in predecessor validation #${predecessorValidationId}`));
                return;
            }

            // Copy workload tests
            if (predecessorWorkloadTests) {
                this.setWorkloadTests(predecessorWorkloadTests);
                await this.saveWorkloadTests();
                console.log(chalk.green(`✅ Copied workload tests from predecessor`));
            }

            // Copy item tests
            if (predecessorItemTests && Object.keys(predecessorItemTests).length > 0) {
                for (const [itemName, itemTest] of Object.entries(predecessorItemTests)) {
                    this.setItemTests(itemName, itemTest);
                    await this.saveItemTests(itemName);
                }
                console.log(chalk.green(`✅ Copied ${Object.keys(predecessorItemTests).length} item test(s) from predecessor`));
            }

            console.log(chalk.green(`✅ Successfully copied test files from predecessor #${predecessorValidationId}`));

        } catch (error) {
            console.log(chalk.red(`❌ Failed to copy tests from predecessor: ${error.message}`));
            if (process.env.DEBUG) {
                console.error(error.stack);
            }
            console.log(chalk.white(`ℹ️  You can manually copy test files if needed`));
        }
    }

    // ==================== UTILITY METHODS ====================
    
    /**
     * Extract workload name from validation directory path
     * @param {string} validationDir - Validation directory path
     * @returns {string|null} Workload name or null
     */
    static extractWorkloadNameFromValidationDir(validationDir) {
        if (!validationDir) return null;
        const parts = validationDir.split(path.sep);
        return parts[parts.length - 3]; // WorkloadName is the third-to-last part
    }

    /**
     * Save JSON file with directory creation
     * @param {string} filePath - File path
     * @param {Object} content - Content to save
     * @private
     */
    async _saveJsonFile(filePath, content) {
        const dirPath = path.dirname(filePath);
        await fs.mkdir(dirPath, { recursive: true });
        await fs.writeFile(filePath, JSON.stringify(content, null, 2));
    }


    // ==================== DIRECTORY METHODS ====================
    
    /**
     * Create the validation directory structure
     * @returns {Promise<string>} Path to created directory
     */
    async createValidationDirectory() {
        const resultsDir = ValidationContext._getResultsDirectory();
        const dirPath = path.join(resultsDir, this.workloadName, this.stage, this.validationId);

        await fs.mkdir(dirPath, { recursive: true });
        console.log(`Validation directory created: ${dirPath}`);
        return dirPath;
    }

    /**
     * Create ValidationContext from validation directory path
     * @param {string} validationDir - Path to validation directory
     * @returns {ValidationContext} ValidationContext object
     */
    static _fromValidationDirectory(validationDir) {
        const path = require('path');
        const normalized = validationDir.replace(/\\/g, '/');
        const parts = normalized.split('/');
        
        // Find the Results directory index
        const resultsIndex = parts.findIndex(p => p === 'Results');
        
        if (resultsIndex === -1 || parts.length < resultsIndex + 4) {
            throw new Error(`Invalid validation directory format: ${validationDir}. Expected: .../Results/{WorkloadName}/{Stage}/{validationId}`);
        }
        
        // Expected format: ...Results/{WorkloadName}/{Stage}/{validationId}
        const workloadName = parts[resultsIndex + 1];
        const stage = parts[resultsIndex + 2];
        const validationId = parts[resultsIndex + 3];
        
        const info = new ValidationContext(validationId, workloadName, stage);
        info._validationDir = validationDir; // Cache the original path
        return info;
    }


    /**
     * Find validation directory by Validation ID or workload name/stage
     * @param {string} validationId - Validation ID (optional if workloadName/stage provided)
     * @param {string} workloadName - Workload name (optional if validationId provided)
     * @param {string} stage - Stage (optional if validationId provided)
     * @param {string} baseDir - Base directory (optional, defaults to Results)
     * @returns {Promise<string>} Full directory path
     * @throws {Error} If directory cannot be found
     */
    static async _findValidationDirectory(validationId, workloadName, stage, baseDir) {
        const resultsBase = baseDir || ValidationContext._getResultsDirectory();

        if(validationId && workloadName && stage){
            const directPath = path.join(ValidationContext._getResultsDirectory(), workloadName, stage, validationId);
            await fs.mkdir(directPath, { recursive: true });
            return directPath;
        } 

        if (validationId) {
            // Search for Validation ID in all workload directories
            try {
                const workloads = await fs.readdir(resultsBase);
                for (const workload of workloads) {
                    const workloadPath = path.join(resultsBase, workload);
                    const stat = await fs.stat(workloadPath);
                    if (!stat.isDirectory()) continue;

                    // Check all stage directories
                    const stages = await fs.readdir(workloadPath);
                    for (const stageDir of stages) {
                        const stagePath = path.join(workloadPath, stageDir);
                        const stageStat = await fs.stat(stagePath);
                        if (!stageStat.isDirectory()) continue;

                        // Check for Validation ID directory
                        const validationPath = path.join(stagePath, validationId);
                        try {
                            const validationStat = await fs.stat(validationPath);
                            if (validationStat.isDirectory()) {
                                return validationPath;
                            }
                        } catch (err) {
                            // Directory doesn't exist, continue
                        }
                    }
                }
            } catch (error) {
                // Continue to other methods
            }
        }

        if (workloadName && stage) {
            // Direct path construction with stage
            const directPath = path.join(resultsBase, workloadName, stage);
            try {
                const stat = await fs.stat(directPath);
                if (stat.isDirectory()) {
                    // Find latest Validation ID directory if exists
                    const contents = await fs.readdir(directPath);
                    const validationDirs = contents.filter(item => /^\d+$/.test(item));
                    if (validationDirs.length > 0) {
                        // Use latest (highest number) Validation ID
                        const latestvalidationId = validationDirs.sort((a, b) => parseInt(b) - parseInt(a))[0];
                        return path.join(directPath, latestvalidationId);
                    }
                    return directPath;
                }
            } catch (error) {
                // Directory doesn't exist
            }
        }

        if (workloadName && !stage) {
            // Search all stages for workload without specific stage
            const workloadPath = path.join(resultsBase, workloadName);
            try {
                const stat = await fs.stat(workloadPath);
                if (stat.isDirectory()) {
                    const stages = await fs.readdir(workloadPath);
                    // Collect all Validation ID directories across all stages
                    const allValidationDirs = [];
                    for (const stageDir of stages) {
                        const stagePath = path.join(workloadPath, stageDir);
                        const stageStat = await fs.stat(stagePath);
                        if (stageStat.isDirectory()) {
                            const contents = await fs.readdir(stagePath);
                            const validationDirs = contents
                                .filter(item => /^\d+$/.test(item))
                                .map(item => ({
                                    path: path.join(stagePath, item),
                                    validationId: parseInt(item),
                                    stage: stageDir
                                }));
                            allValidationDirs.push(...validationDirs);
                        }
                    }

                    if (allValidationDirs.length > 0) {
                        // Use latest (highest number) Validation ID across all stages
                        const latest = allValidationDirs.sort((a, b) => b.validationId - a.validationId)[0];
                        return latest.path;
                    }
                }
            } catch (error) {
                // Directory doesn't exist or error reading
            }
        }

        throw new Error('Could not find results directory. Please specify validationId or workloadName and stage');
    }

    /**
     * Find and load existing ValidationContext by Validation ID, workload name, or path
     * @param {Object} options - Search options
     * @param {string} options.validationId - Validation ID to search for
     * @param {string} options.workloadName - Workload name
     * @param {string} options.stage - Stage
     * @param {string} options.resume - Resume from path
     * @returns {Promise<ValidationContext|null>} ValidationContext object or null
     */
    static async load(options) {
        let validationContext = null;
        try {
            let validationDir = null;
            
            if (options.resume) {
                validationDir = options.resume;
            } else if (options.validationId) {
                // Only search for existing directory if we have a specific validation ID
                validationDir = await ValidationContext._findValidationDirectory(
                    options.validationId,
                    options.workloadName,
                    options.workloadStage || options.stage
                );
            }
            
            if (validationDir) {
                validationContext = ValidationContext._fromValidationDirectory(validationDir);
                console.log(chalk.white(`Using validation context: ${validationContext} with output directory ${validationContext._getValidationDirectory()}\n`));
            } else {
                // Create new validation context
                if (options.workloadName && (options.workloadStage || options.stage)) {
                    const stage = options.workloadStage || options.stage;
                    
                    // Generate a new validation ID if not provided
                    let validationId = options.validationId;
                    let initialMetadata = null;
                    
                    if (!validationId) {
                        // Use existing metadataHandler if provided, otherwise create new one
                        let store;
                        if (options.metadataHandler) {
                            store = options.metadataHandler;
                        } else {
                            const ValidationStoreFactory = require('../metadata/validation_store_factory');
                            const storeFactory = options.storeFactory || new ValidationStoreFactory();
                            store = await storeFactory.create();
                        }
                        
                        // Create minimal metadata to generate ID
                        const tempMetadata = {
                            workloadName: options.workloadName,
                            stage: stage
                        };
                        
                        initialMetadata = await store.create(tempMetadata);
                        validationId = initialMetadata.validationId;
                    }
                    
                    validationContext = new ValidationContext(validationId, options.workloadName, stage);
                    
                    // Set initial metadata if it was created
                    if (initialMetadata) {
                        validationContext.setMetadata(initialMetadata);
                        await validationContext.saveMetadata();
                    }
                    
                    console.log(chalk.green(`✅ Created new validation context: ${validationContext}`));
                } else {
                    console.warn('⚠️ Insufficient information to create validation context - need workloadName and stage');
                }
            }            
        } catch (error) {
            console.error(`❌ Error loading validation context: ${error.message}`);
        }
        return validationContext;
    }


    /**
     * Convert to plain object
     * @returns {Object}
     */
    toObject() {
        return {
            validationId: this._validationId,
            workloadName: this._workloadName,
            stage: this._stage
        };
    }

    /**
     * Get a display string for this validation
     * @returns {string}
     */
    toString() {
        return `${this._workloadName} (${this._stage}) - Validation #${this._validationId}`;
    }

    // Getter methods for public access
    get validationId() {
        return this._validationId;
    }

    get workloadName() {
        return this._workloadName;
    }

    get stage() {
        return this._stage;
    }


}

module.exports = ValidationContext;
