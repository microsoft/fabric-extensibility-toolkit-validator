/**
 * Local Validation Store
 * ======================
 * 
 * Local filesystem implementation of ValidationStoreInterface.
 * Stores validation metadata as JSON files in the Results directory with organized folder structure.
 * 
 * Features:
 * --------
 * - JSON file storage in Results/{workloadName}/{stage}/{validationId}/
 * - Automatic directory creation and file management
 * - Atomic writes with backup/restore on failure
 * - File-based attachments with symlinks/copies
 * - Query operations using filesystem scans
 * - Local workflow state tracking
 * 
 * File Structure:
 * --------------
 * ```
 * Results/
 * ├── _metadata/
 * │   ├── index.json                    ← Global metadata index
 * │   └── queries/                      ← Cached query results
 * └── {workloadName}/
 *     └── {stage}/
 *         └── {validationId}/
 *             ├── {workloadName}_Metadata.json  ← Primary metadata file
 *             ├── {workloadName}_Workload_Tests.json
 *             ├── {workloadName}_{itemName}_Item_Tests.json
 *             └── _metadata/            ← Metadata files subdirectory
 *                 ├── comments.json     ← Comments/notes log
 *                 ├── attachments/      ← File attachments directory
 *                 └── history/          ← Change history
 * ```
 * 
 * Advantages:
 * ----------
 * - No external dependencies or authentication
 * - Full offline operation capability
 * - Direct file access for debugging and inspection
 * - Git-friendly for version control
 * - Fast local operations
 * - Easy backup and restore
 * 
 * @class LocalValidationStore
 * @extends ValidationStoreInterface
 */

const ValidationStoreInterface = require('./validation_store_interface');
const ValidationStatus = require('../orchestrators/validation_status');
const ValidationStage = require('../orchestrators/validation_stage');
const config = require('../config');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

class LocalValidationStore extends ValidationStoreInterface {
    constructor(localConfig = {}) {
        super(localConfig);
        
        // Use the same Results directory configuration as ValidationContext
        this.projectDir = this._getProjectDirectory();
        this.resultsDir = localConfig.resultsDir || this._getResultsDirectory();
        this.metadataDir = path.join(this.resultsDir, '_metadata');
        this.indexFile = path.join(this.metadataDir, 'index.json');
        
        // Ensure base directories exist
        this.ensureDirectories();
    }

    /**
     * Get project root directory (same logic as ValidationContext)
     * @returns {string} Project root directory
     */
    _getProjectDirectory() {
        return path.join(__dirname, '..', '..'); // From metadata to project root
    }

    /**
     * Get Results directory (same logic as ValidationContext)
     * @returns {string} Results directory path
     */
    _getResultsDirectory() {
        return path.join(this._getProjectDirectory(), config.paths.resultsDir);
    }

    /**
     * Initialize local handler - create directory structure
     */
    async initialize() {
        const logger = require('../utils/logger');
        logger.debug(`📋 Initializing LocalValidationStore...`);
        logger.debug(`   📁 Results directory: ${path.resolve(this.resultsDir)}`);
        logger.debug(`   📁 Metadata directory: ${path.resolve(this.metadataDir)}`);
        
        this.ensureDirectories();
        await this.loadOrCreateIndex();
        
        logger.debug(`✅ Local metadata handler initialized`);
    }

    // ==================== CORE CRUD OPERATIONS ====================

    /**
     * Get metadata by validation ID
     */
    async getById(validationId) {
        try {
            // Find metadata file by validation ID
            const metadataPath = await this.findMetadataPath(validationId);
            if (!metadataPath) {
                console.log(`📝 Metadata not found for validation ID: ${validationId}`);
                
                // Ask user if they want to create new metadata
                const inquirer = require('inquirer');
                const createAnswer = await inquirer.prompt([
                    {
                        type: 'confirm',
                        name: 'createNew',
                        message: `Would you like to create a new metadata entry for validation ID ${validationId}?`,
                        default: true
                    }
                ]);
                
                if (!createAnswer.createNew) {
                    console.log(`   Skipping metadata creation for ${validationId}`);
                    return null;
                }
                
                console.log(`   Creating new metadata entry...`);
                
                // Prompt user for metadata information
                const newMetadata = await this.promptForNewMetadata(validationId);
                
                // Create the new metadata entry
                const createdMetadata = await this.create(newMetadata);
                
                console.log(`✅ Created new metadata entry for ${createdMetadata.workloadName}`);
                return createdMetadata;
            }
            
            // Read and parse metadata file
            const metadataContent = fs.readFileSync(metadataPath, 'utf8');
            const metadata = JSON.parse(metadataContent);
            
            return metadata;
        } catch (error) {
            console.error(`❌ Failed to get metadata for ID ${validationId}:`, error.message);
            return null;
        }
    }

    /**
     * Create new metadata entry
     */
    async create(metadata) {
        try {
            // Validate metadata structure (allow missing ID for creation)
            const validation = this.validateMetadata(metadata, true);
            if (!validation.isValid) {
                throw new Error(`Invalid metadata: ${validation.errors.join(', ')}`);
            }
            
            // Check for existing validations for this workload and stage
            const existingValidationId = await this.checkForExistingValidation(metadata.workloadName, metadata.stage);
            
            if (existingValidationId) {
                // Add visual separation and clear messaging
                console.log('\n' + '═'.repeat(60));
                console.log('🔍 EXISTING VALIDATION DETECTED');
                console.log('═'.repeat(60));
                
                // Prompt user to continue existing or create new
                const inquirer = require('inquirer');
                const answer = await inquirer.prompt([
                    {
                        type: 'list',
                        name: 'action',
                        message: `What would you like to do?`,
                        choices: [
                            { 
                                name: `📂 Continue with existing validation #${existingValidationId}`, 
                                value: 'continue' 
                            },
                            { 
                                name: `✨ Create a new validation (will be #${parseInt(existingValidationId) + 1})`, 
                                value: 'new' 
                            }
                        ],
                        default: 'continue'
                    }
                ]);
                
                console.log('═'.repeat(60));
                
                if (answer.action === 'continue') {
                    console.log(`✅ Using existing validation #${existingValidationId}`);
                    console.log('═'.repeat(60) + '\n');
                    // Return existing metadata
                    return await this.getById(existingValidationId);
                } else {
                    console.log(`✨ Creating new validation #${parseInt(existingValidationId) + 1}`);
                    console.log('═'.repeat(60) + '\n');
                }
            }
            
            // Generate validation ID if not provided (either new validation or user chose to create new)
            if (!metadata.validationId) {
                metadata.validationId = this.generateValidationId(metadata.workloadName, metadata.stage);
            }
            
            // Create directory structure
            const validationDir = path.join(this.resultsDir, metadata.workloadName, metadata.stage, metadata.validationId);
            const metadataDir = path.join(validationDir, '_metadata');
            this.ensureDirectory(validationDir);
            this.ensureDirectory(metadataDir);
            
            // Add creation timestamp
            metadata.createdDate = metadata.createdDate || new Date().toISOString();
            metadata.updatedDate = new Date().toISOString();
            
            // Write main metadata file to validation directory (not _metadata subdirectory)
            const metadataFileName = `${metadata.workloadName}_Metadata.json`;
            const metadataPath = path.join(validationDir, metadataFileName);
            await this.writeJsonFile(metadataPath, metadata);
            
            // Update index
            await this.updateIndex(metadata);
            
            const logger = require('../utils/logger');
            logger.debug(`✅ Created metadata for ${metadata.workloadName} (ID: ${metadata.validationId})`);
            return metadata;
        } catch (error) {
            console.error(`❌ Failed to create metadata:`, error.message);
            throw error;
        }
    }

    /**
     * Update existing metadata
     */
    async update(validationId, updates) {
        try {
            // Get existing metadata
            const existing = await this.getById(validationId);
            if (!existing) {
                throw new Error(`Metadata not found for ID: ${validationId}`);
            }
            
            // Merge updates
            const updated = { ...existing, ...updates };
            updated.updatedDate = new Date().toISOString();
            
            // Validate updated metadata
            const validation = this.validateMetadata(updated);
            if (!validation.isValid) {
                throw new Error(`Invalid metadata update: ${validation.errors.join(', ')}`);
            }
            
            // Create backup of existing file
            const metadataPath = await this.findMetadataPath(validationId);
            const backupPath = `${metadataPath}.backup.${Date.now()}`;
            fs.copyFileSync(metadataPath, backupPath);
            
            try {
                // Write updated metadata
                await this.writeJsonFile(metadataPath, updated);
                
                // Update index
                await this.updateIndex(updated);
                
                // Record change in history
                await this.recordHistoryEntry(validationId, 'update', updates);
                
                // Clean up backup
                fs.unlinkSync(backupPath);
                
                console.log(`✅ Updated metadata for ${updated.workloadName} (ID: ${validationId})`);
                return updated;
            } catch (writeError) {
                // Restore from backup on failure
                fs.copyFileSync(backupPath, metadataPath);
                fs.unlinkSync(backupPath);
                throw writeError;
            }
        } catch (error) {
            console.error(`❌ Failed to update metadata for ID ${validationId}:`, error.message);
            throw error;
        }
    }

    /**
     * Delete metadata entry
     */
    async delete(validationId) {
        try {
            const metadataPath = await this.findMetadataPath(validationId);
            if (!metadataPath) {
                return false;
            }
            
            // Get metadata before deletion for index update
            const metadata = await this.getById(validationId);
            
            // Move entire directory to deleted folder
            const metadataDir = path.dirname(metadataPath);
            const deletedDir = path.join(this.metadataDir, 'deleted', `${validationId}_${Date.now()}`);
            this.ensureDirectory(path.dirname(deletedDir));
            
            // Move directory
            fs.renameSync(metadataDir, deletedDir);
            
            // Remove from index
            await this.removeFromIndex(validationId);
            
            console.log(`✅ Deleted metadata for ID ${validationId} (moved to ${deletedDir})`);
            return true;
        } catch (error) {
            console.error(`❌ Failed to delete metadata for ID ${validationId}:`, error.message);
            return false;
        }
    }

    // ==================== VALIDATION STATE OPERATIONS ====================

    /**
     * Update validation status
     */
    async updateValidationStatus(validationId, status, options = {}) {
        const statusUpdate = {
            validation: {
                status: status,
                at: options.at || new Date().toISOString(),
                by: options.by || 'System',
                reason: options.reason || 'Status updated'
            }
        };
        
        await this.update(validationId, statusUpdate);
        
        // Add status change comment
        await this.addComment(validationId, 
            `Status changed to ${status} by ${statusUpdate.validation.by}${options.reason ? `: ${options.reason}` : ''}`,
            'status_change'
        );
    }

    /**
     * Update test statistics
     */
    async updateTestStatistics(validationId, statistics) {
        const statisticsUpdate = {
            validation: {
                testStatistics: statistics,
                statisticsUpdated: new Date().toISOString()
            }
        };
        
        await this.update(validationId, statisticsUpdate);
    }

    /**
     * Add comment/note to metadata
     */
    async addComment(validationId, content, type = 'update') {
        try {
            const metadataPath = await this.findMetadataPath(validationId);
            if (!metadataPath) {
                throw new Error(`Metadata not found for ID: ${validationId}`);
            }
            
            // Comments should go in the _metadata subdirectory
            const validationDir = path.dirname(metadataPath);
            const commentsPath = path.join(validationDir, '_metadata', 'comments.json');
            
            // Load existing comments or create new array
            let comments = [];
            if (fs.existsSync(commentsPath)) {
                const commentsContent = fs.readFileSync(commentsPath, 'utf8');
                comments = JSON.parse(commentsContent);
            }
            
            // Add new comment
            const comment = {
                id: crypto.randomUUID(),
                type: type,
                content: content,
                timestamp: new Date().toISOString(),
                author: 'System' // Could be enhanced to track actual user
            };
            
            comments.push(comment);
            
            // Write updated comments
            await this.writeJsonFile(commentsPath, comments);
            
            console.log(`✅ Added ${type} comment to ${validationId}`);
        } catch (error) {
            console.error(`❌ Failed to add comment:`, error.message);
            throw error;
        }
    }

    // ==================== FILE ATTACHMENT OPERATIONS ====================

    /**
     * Attach file to metadata entry
     */
    async attachFile(validationId, filePath, options = {}) {
        try {
            const metadataPath = await this.findMetadataPath(validationId);
            if (!metadataPath) {
                throw new Error(`Metadata not found for ID: ${validationId}`);
            }
            
            if (!fs.existsSync(filePath)) {
                throw new Error(`File not found: ${filePath}`);
            }
            
            // Create attachments directory inside _metadata
            const metadataDir = path.dirname(metadataPath);
            const attachmentsDir = path.join(metadataDir, 'attachments');
            this.ensureDirectory(attachmentsDir);
            
            // Generate attachment info
            const fileName = path.basename(filePath);
            const fileStats = fs.statSync(filePath);
            const attachmentId = crypto.randomUUID();
            const attachmentFileName = `${attachmentId}_${fileName}`;
            const attachmentPath = path.join(attachmentsDir, attachmentFileName);
            
            // Copy file to attachments directory
            fs.copyFileSync(filePath, attachmentPath);
            
            // Create attachment metadata
            const attachment = {
                id: attachmentId,
                originalFileName: fileName,
                storedFileName: attachmentFileName,
                filePath: attachmentPath,
                size: fileStats.size,
                uploadedAt: new Date().toISOString(),
                description: options.description || '',
                category: options.category || 'general',
                mimeType: this.getMimeType(fileName)
            };
            
            // Load attachments index
            const attachmentsIndexPath = path.join(attachmentsDir, 'index.json');
            let attachments = [];
            if (fs.existsSync(attachmentsIndexPath)) {
                const indexContent = fs.readFileSync(attachmentsIndexPath, 'utf8');
                attachments = JSON.parse(indexContent);
            }
            
            // Add new attachment
            attachments.push(attachment);
            await this.writeJsonFile(attachmentsIndexPath, attachments);
            
            console.log(`✅ Attached file ${fileName} to ${validationId} (ID: ${attachmentId})`);
            return attachment;
        } catch (error) {
            console.error(`❌ Failed to attach file:`, error.message);
            throw error;
        }
    }

    /**
     * List attached files
     */
    async listAttachments(validationId) {
        try {
            const metadataPath = await this.findMetadataPath(validationId);
            if (!metadataPath) {
                return [];
            }
            
            const metadataDir = path.dirname(metadataPath);
            const attachmentsIndexPath = path.join(metadataDir, 'attachments', 'index.json');
            if (!fs.existsSync(attachmentsIndexPath)) {
                return [];
            }
            
            const indexContent = fs.readFileSync(attachmentsIndexPath, 'utf8');
            return JSON.parse(indexContent);
        } catch (error) {
            console.error(`❌ Failed to list attachments:`, error.message);
            return [];
        }
    }

    // ==================== QUERY OPERATIONS ====================

    /**
     * Find metadata entries by criteria
     */
    async findByCriteria(criteria) {
        try {
            const index = await this.loadIndex();
            let results = Object.values(index.entries);
            
            // Apply filters
            if (criteria.workloadName) {
                results = results.filter(entry => 
                    entry.workloadName && entry.workloadName.toLowerCase().includes(criteria.workloadName.toLowerCase()));
            }
            
            if (criteria.stage) {
                results = results.filter(entry => entry.stage === criteria.stage);
            }
            
            if (criteria.status) {
                results = results.filter(entry => entry.validation?.status === criteria.status);
            }
            
            if (criteria.createdAfter) {
                const afterDate = new Date(criteria.createdAfter);
                results = results.filter(entry => new Date(entry.createdDate) > afterDate);
            }
            
            if (criteria.createdBefore) {
                const beforeDate = new Date(criteria.createdBefore);
                results = results.filter(entry => new Date(entry.createdDate) < beforeDate);
            }
            
            // Load full metadata for results
            const fullResults = await Promise.all(
                results.map(entry => this.getById(entry.validationId))
            );
            
            return fullResults.filter(result => result !== null);
        } catch (error) {
            console.error(`❌ Failed to find by criteria:`, error.message);
            return [];
        }
    }

    /**
     * List all metadata entries with pagination
     */
    async list(options = {}) {
        try {
            const index = await this.loadIndex();
            let entries = Object.values(index.entries);
            
            // Sort by specified field
            if (options.sortBy) {
                entries.sort((a, b) => {
                    const aValue = a[options.sortBy] || '';
                    const bValue = b[options.sortBy] || '';
                    
                    if (options.sortOrder === 'desc') {
                        return bValue.localeCompare(aValue);
                    } else {
                        return aValue.localeCompare(bValue);
                    }
                });
            }
            
            // Apply pagination
            const offset = options.offset || 0;
            const limit = options.limit || entries.length;
            const paginatedEntries = entries.slice(offset, offset + limit);
            
            // Load full metadata for paginated results
            const items = await Promise.all(
                paginatedEntries.map(entry => this.getById(entry.validationId))
            );
            
            return {
                items: items.filter(item => item !== null),
                total: entries.length,
                offset: offset,
                limit: limit,
                hasMore: offset + limit < entries.length
            };
        } catch (error) {
            console.error(`❌ Failed to list metadata:`, error.message);
            return { items: [], total: 0, offset: 0, limit: 0, hasMore: false };
        }
    }

    // ==================== WORKFLOW OPERATIONS ====================

    /**
     * Approve validation
     */
    async approve(context, options = {}) {
        try {
            const metadata = await context.getMetadata();
            const validationId = metadata.validationId;
            
            console.log(`\n✅ Approving validation for local ID ${validationId}...`);
            
            // Use standard addValidationStatus for comprehensive comment
            await this.addValidationStatus(context);
            
            // Update status to approved
            await this.updateValidationStatus(validationId, ValidationStatus.APPROVED, {
                by: options.by || 'Certification Team',
                reason: options.reason || 'Validation approved'
            });
            
            // Add approval comment
            const approvalComment = `✅ VALIDATION APPROVED\n` +
                `Approved by: ${options.by || 'Certification Team'}\n` +
                `Reason: ${options.reason || 'All requirements met'}\n` +
                `Conditional: ${options.conditional ? 'Yes' : 'No'}\n` +
                `Timestamp: ${new Date().toISOString()}`;
            
            await this.addComment(validationId, approvalComment, 'approval');
            
            // TODO: Create enablement task (would need integration with task management)
            
            return {
                success: true,
                validationId,
                status: ValidationStatus.APPROVED,
                approvedBy: options.by || 'Certification Team',
                approvedAt: new Date().toISOString()
            };
        } catch (error) {
            console.error(`❌ Failed to approve validation:`, error.message);
            throw error;
        }
    }

    /**
     * Reject validation
     */
    async reject(context, options = {}) {
        try {
            const metadata = await context.getMetadata();
            const validationId = metadata.validationId;
            
            console.log(`\n❌ Rejecting validation for local ID ${validationId}...`);
            
            // Use standard addValidationStatus for comprehensive comment
            await this.addValidationStatus(context);
            
            // Update status to rejected
            await this.updateValidationStatus(validationId, ValidationStatus.REJECTED, {
                by: options.by || 'Certification Team',
                reason: options.reason || 'Validation requirements not met'
            });
            
            // Add rejection comment
            const rejectionComment = `❌ VALIDATION REJECTED\n` +
                `Rejected by: ${options.by || 'Certification Team'}\n` +
                `Reason: ${options.reason || 'Requirements not met'}\n` +
                `Issues: ${options.issues?.join(', ') || 'See validation report'}\n` +
                `Timestamp: ${new Date().toISOString()}`;
            
            await this.addComment(validationId, rejectionComment, 'rejection');
            
            return {
                success: true,
                validationId,
                status: ValidationStatus.REJECTED,
                rejectedBy: options.by || 'Certification Team',
                rejectedAt: new Date().toISOString()
            };
        } catch (error) {
            console.error(`❌ Failed to reject validation:`, error.message);
            throw error;
        }
    }

    // ==================== HELPER METHODS ====================

    /**
     * Check for existing validation in the workload/stage directory
     * @param {string} workloadName - Workload name
     * @param {string} stage - Validation stage
     * @returns {Promise<string|null>} Existing validation ID or null
     * @private
     */
    async checkForExistingValidation(workloadName, stage) {
        if (!workloadName || !stage) {
            return null;
        }
        
        const workloadStageDir = path.join(this.resultsDir, workloadName, stage);
        
        if (!fs.existsSync(workloadStageDir)) {
            return null;
        }
        
        try {
            // Get all existing validation ID directories
            const existingDirs = fs.readdirSync(workloadStageDir, { withFileTypes: true })
                .filter(dirent => dirent.isDirectory())
                .map(dirent => dirent.name)
                .filter(name => /^\d+$/.test(name)) // Only numeric directory names
                .map(name => parseInt(name, 10))
                .filter(id => !isNaN(id));
            
            if (existingDirs.length > 0) {
                // Return the highest (latest) validation ID
                return Math.max(...existingDirs).toString();
            }
        } catch (error) {
            console.warn(`⚠️ Could not read existing validation IDs: ${error.message}`);
        }
        
        return null;
    }

    /**
     * Prompt user for new metadata information
     * @private
     */
    async promptForNewMetadata(validationId) {
        const inquirer = require('inquirer');
        
        console.log(`\n🔧 Setting up new validation metadata for ID: ${validationId}`);
        console.log(`   This will create a new metadata entry in the local storage.`);
        
        const answers = await inquirer.prompt([
            {
                type: 'input',
                name: 'workloadName',
                message: 'Enter the Workload Name (e.g., Publisher.WorkloadName):',
                validate: (input) => {
                    if (!input || input.trim() === '') {
                        return 'Workload name is required';
                    }
                    if (!input.includes('.')) {
                        return 'Workload name should include publisher (e.g., Publisher.WorkloadName)';
                    }
                    return true;
                }
            },
            {
                type: 'list',
                name: 'stage',
                message: 'Select the Certification Stage:',
                choices: [
                    { name: 'Preview (Public Preview)', value: 'Preview' },
                    { name: 'General Availability (GA)', value: 'GeneralAvailability' }
                ],
                default: 'Preview'
            },
            {
                type: 'input',
                name: 'owner',
                message: 'Enter the Workload Owner/Team:',
                default: ''
            },
            {
                type: 'input',
                name: 'contact',
                message: 'Enter the Publisher Contact Email:',
                validate: (input) => {
                    if (input && input.includes('@')) {
                        return true;
                    }
                    if (input === '') {
                        return true; // Allow empty
                    }
                    return 'Please enter a valid email address or leave empty';
                }
            },
            {
                type: 'input',
                name: 'publisherURL',
                message: 'Enter the Publisher URL (optional):',
                default: ''
            },
            {
                type: 'input',
                name: 'versionNumber',
                message: 'Enter the Version Number:',
                default: '1.0.0',
                validate: (input) => {
                    if (!input || input.trim() === '') {
                        return 'Version number is required';
                    }
                    // Basic semantic version validation
                    if (!/^\d+\.\d+\.\d+/.test(input.trim())) {
                        return 'Version should be in format X.Y.Z (e.g., 1.0.0)';
                    }
                    return true;
                }
            }
        ]);
        
        // Create metadata object
        const metadata = {
            validationId: validationId,
            workloadName: answers.workloadName.trim(),
            stage: answers.stage,
            owner: answers.owner.trim() || '',
            contact: answers.contact.trim() || '',
            publisherURL: answers.publisherURL.trim() || '',
            publishingTenant: '',
            versionNumber: answers.versionNumber.trim(),
            attestation: '',
            responderEmail: answers.contact.trim() || '',
            knownLimitations: '',
            requestConditionalApproval: 'false',
            validation: {
                status: ValidationStatus.IN_PROGRESS,
                at: new Date().toISOString(),
                by: 'Local Handler',
                notes: 'Created via local metadata handler interactive prompt'
            }
        };
        
        // Show summary before creating
        console.log(`\n📋 Creating metadata with the following information:`);
        console.log(`   Validation ID: ${metadata.validationId}`);
        console.log(`   Workload: ${metadata.workloadName}`);
        console.log(`   Stage: ${ValidationStage.getDisplayName(metadata.stage)}`);
        console.log(`   Owner: ${metadata.owner || 'Not specified'}`);
        console.log(`   Contact: ${metadata.contact || 'Not specified'}`);
        console.log(`   Version: ${metadata.versionNumber}`);
        
        return metadata;
    }

    /**
     * Ensure directory exists
     */
    ensureDirectory(dirPath) {
        if (!fs.existsSync(dirPath)) {
            fs.mkdirSync(dirPath, { recursive: true });
        }
    }

    /**
     * Ensure all required directories exist
     */
    ensureDirectories() {
        this.ensureDirectory(this.resultsDir);
        this.ensureDirectory(this.metadataDir);
        this.ensureDirectory(path.join(this.metadataDir, 'queries'));
        this.ensureDirectory(path.join(this.metadataDir, 'deleted'));
    }

    /**
     * Get metadata directory for given metadata
     */
    getMetadataDirectory(metadata) {
        return path.join(this.resultsDir, metadata.workloadName, metadata.stage, metadata.validationId, '_metadata');
    }

    /**
     * Find metadata file path by validation ID
     */
    async findMetadataPath(validationId) {
        const index = await this.loadIndex();
        const entry = index.entries[validationId];
        
        if (!entry) {
            return null;
        }
        
        const metadataFileName = `${entry.workloadName}_Metadata.json`;
        const metadataPath = path.join(
            this.resultsDir, 
            entry.workloadName, 
            entry.stage, 
            entry.validationId, 
            metadataFileName
        );
        
        return fs.existsSync(metadataPath) ? metadataPath : null;
    }

    /**
     * Generate unique validation ID
     */
    generateValidationId(workloadName, stage) {
        if (!workloadName || !stage) {
            // Fallback to timestamp-based ID if workload info not available
            return `local_${Date.now()}_${require('crypto').randomBytes(4).toString('hex')}`;
        }
        
        // Find the next sequential validation ID for this workload and stage
        const workloadStageDir = path.join(this.resultsDir, workloadName, stage);
        
        let nextId = 1;
        
        if (fs.existsSync(workloadStageDir)) {
            try {
                // Get all existing validation ID directories
                const existingDirs = fs.readdirSync(workloadStageDir, { withFileTypes: true })
                    .filter(dirent => dirent.isDirectory())
                    .map(dirent => dirent.name)
                    .filter(name => /^\d+$/.test(name)) // Only numeric directory names
                    .map(name => parseInt(name, 10))
                    .filter(id => !isNaN(id));
                
                if (existingDirs.length > 0) {
                    nextId = Math.max(...existingDirs) + 1;
                }
            } catch (error) {
                console.warn(`⚠️ Could not read existing validation IDs, using ID 1: ${error.message}`);
            }
        }
        
        return nextId.toString();
    }

    /**
     * Write JSON file atomically
     */
    async writeJsonFile(filePath, data) {
        const content = JSON.stringify(data, null, 2);
        const tempPath = `${filePath}.tmp`;
        
        // Write to temporary file first
        fs.writeFileSync(tempPath, content, 'utf8');
        
        // Atomic rename
        fs.renameSync(tempPath, filePath);
    }

    /**
     * Load or create metadata index
     */
    async loadOrCreateIndex() {
        if (fs.existsSync(this.indexFile)) {
            return this.loadIndex();
        } else {
            const newIndex = {
                version: '1.0.0',
                created: new Date().toISOString(),
                updated: new Date().toISOString(),
                entries: {}
            };
            
            await this.writeJsonFile(this.indexFile, newIndex);
            return newIndex;
        }
    }

    /**
     * Load metadata index
     */
    async loadIndex() {
        try {
            const content = fs.readFileSync(this.indexFile, 'utf8');
            return JSON.parse(content);
        } catch (error) {
            console.warn(`⚠️ Failed to load metadata index, creating new one`);
            return await this.loadOrCreateIndex();
        }
    }

    /**
     * Update metadata index
     */
    async updateIndex(metadata) {
        const index = await this.loadIndex();
        
        index.entries[metadata.validationId] = {
            validationId: metadata.validationId,
            workloadName: metadata.workloadName,
            stage: metadata.stage,
            createdDate: metadata.createdDate,
            updatedDate: metadata.updatedDate,
            status: metadata.validation?.status || ValidationStatus.IN_PROGRESS
        };
        
        index.updated = new Date().toISOString();
        
        await this.writeJsonFile(this.indexFile, index);
    }

    /**
     * Remove entry from index
     */
    async removeFromIndex(validationId) {
        const index = await this.loadIndex();
        delete index.entries[validationId];
        index.updated = new Date().toISOString();
        await this.writeJsonFile(this.indexFile, index);
    }

    /**
     * Record history entry
     */
    async recordHistoryEntry(validationId, action, data) {
        try {
            const metadataPath = await this.findMetadataPath(validationId);
            if (!metadataPath) return;
            
            const metadataDir = path.dirname(metadataPath);
            const historyDir = path.join(metadataDir, 'history');
            this.ensureDirectory(historyDir);
            
            const historyEntry = {
                id: crypto.randomUUID(),
                validationId,
                action,
                data,
                timestamp: new Date().toISOString()
            };
            
            const historyFile = path.join(historyDir, `${Date.now()}_${action}.json`);
            await this.writeJsonFile(historyFile, historyEntry);
        } catch (error) {
            console.warn(`⚠️ Failed to record history entry:`, error.message);
        }
    }

    /**
     * Get MIME type for file extension
     */
    getMimeType(fileName) {
        const ext = path.extname(fileName).toLowerCase();
        const mimeTypes = {
            '.pdf': 'application/pdf',
            '.json': 'application/json',
            '.md': 'text/markdown',
            '.html': 'text/html',
            '.txt': 'text/plain',
            '.zip': 'application/zip',
            '.png': 'image/png',
            '.jpg': 'image/jpeg',
            '.jpeg': 'image/jpeg'
        };
        
        return mimeTypes[ext] || 'application/octet-stream';
    }

    /**
     * Add validation predecessor relationship
     * @param {string} currentId - Current validation ID
     * @param {string} predecessorId - Predecessor validation ID
     * @returns {Promise<void>}
     */
    async addValidationPredecessor(currentId, predecessorId) {
        try {
            // For local storage, just update the metadata to include predecessor reference
            const metadata = await this.getById(currentId);
            if (!metadata) {
                throw new Error(`Metadata not found for current validation ID: ${currentId}`);
            }
            
            metadata.predecessorValidationId = predecessorId;
            await this.update(currentId, metadata);
            
            console.log(`✅ Stored predecessor reference: #${predecessorId}`);
        } catch (error) {
            console.error(`❌ Failed to add validation predecessor: ${error.message}`);
            throw error;
        }
    }

    /**
     * Add validation status update with comprehensive comment
     * @param {ValidationContext} context - Validation context with metadata and test results
     * @returns {Promise<void>}
     */
    async addValidationStatus(context) {
        try {
            const metadata = await context.getMetadata();
            
            // Build comprehensive status comment for local storage
            const validation = metadata.validation || {};
            const summary = validation.testStatistics || {};
            
            const statusComment = `📊 VALIDATION STATUS UPDATE\n` +
                `Status: ${validation.status || 'IN_PROGRESS'}\n` +
                `Workload: ${metadata.workloadName}\n` +
                `Stage: ${metadata.stage}\n` +
                `${validation.reason ? `Reason: ${validation.reason}\n` : ''}` +
                `Updated: ${new Date().toISOString()}\n\n` +
                `Test Results:\n` +
                `- Total Tests: ${summary.totalTests || 0}\n` +
                `- Completed: ${summary.completedTests || 0}\n` +
                `- Passed: ${summary.passedTests || 0} ✅\n` +
                `- Failed: ${summary.failedTests || 0} ❌\n` +
                `- Warnings: ${summary.warningTests || 0} ⚠️\n` +
                `- Pass Rate: ${summary.passRate || 0}%\n` +
                `- Progress: ${summary.completionPercentage || 0}%`;
            
            await this.addComment(metadata.validationId, statusComment, 'status_update');
            
            console.log(`✅ Added validation status comment for ${metadata.validationId}`);
        } catch (error) {
            console.error(`❌ Failed to add validation status: ${error.message}`);
            throw error;
        }
    }
}

module.exports = LocalValidationStore;