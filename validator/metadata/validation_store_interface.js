/**
 * Validation Store Interface
 * =========================
 * 
 * Abstract base class defining the interface for validation storage implementations.
 * Provides standardized CRUD operations for validation metadata across different storage backends.
 * 
 * Purpose:
 * --------
 * - Define contract for validation storage implementations
 * - Ensure consistent API across local, cloud, and other storage types
 * - Enable dependency injection and testability
 * - Support multiple storage backends seamlessly
 * 
 * Implementations:
 * ---------------
 * - LocalValidationStore: Local filesystem JSON storage
 * - Future: CloudValidationStore, DatabaseValidationStore, etc.
 * 
 * Metadata Structure:
 * ------------------
 * ```json
 * {
 *   "workloadName": "Publisher.Workload",
 *   "validationId": "12345",
 *   "stage": "PUBLIC_PREVIEW",
 *   "owner": "Publisher Team",
 *   "contact": "team@publisher.com",
 *   "publisherURL": "https://publisher.com",
 *   "publishingTenant": "tenant-id",
 *   "versionNumber": "1.0.0",
 *   "attestation": "https://docs.publisher.com/attestation",
 *   "responderEmail": "responder@publisher.com",
 *   "knownLimitations": "Known limitations text",
 *   "requestConditionalApproval": "false",
 *   "createdDate": "2025-10-22T10:00:00Z",
 *   "validation": {
 *     "status": "IN_PROGRESS",
 *     "at": "2025-10-22T10:00:00Z",
 *     "by": "Certification Team",
 *     "testStatistics": {
 *       "totalTests": 30,
 *       "completedTests": 25,
 *       "pendingTests": 5,
 *       "passedTests": 20,
 *       "failedTests": 3,
 *       "warningTests": 2,
 *       "passRate": 80,
 *       "completionPercentage": 83
 *     }
 *   }
 * }
 * ```
 * 
 * @abstract
 * @class ValidationStoreInterface
 */
const logger = require('../utils/logger');
const ValidationContext = require('../orchestrators/validation_context');

class ValidationStoreInterface {
    /**
     * Create a validation store
     * @param {Object} config - Store configuration
     */
    constructor(config = {}) {
        if (new.target === ValidationStoreInterface) {
            throw new Error('ValidationStoreInterface is abstract and cannot be instantiated directly');
        }
        
        this.config = config;
        this.storeType = this.constructor.name;
    }

    // ==================== CORE CRUD OPERATIONS ====================

    /**
     * Get metadata by ID
     * @abstract
     * @param {string} id - Metadata identifier (file ID, etc.)
     * @returns {Promise<Object|null>} Metadata object or null if not found
     * @throws {Error} If retrieval fails
     */
    async getById(id) {
        throw new Error('getById() must be implemented by subclass');
    }

    /**
     * Create new metadata entry
     * @abstract
     * @param {Object} metadata - Metadata object to create
     * @returns {Promise<Object>} Created metadata with assigned ID
     * @throws {Error} If creation fails
     */
    async create(metadata) {
        throw new Error('create() must be implemented by subclass');
    }

    /**
     * Update existing metadata
     * @abstract
     * @param {string} id - Metadata identifier
     * @param {Object} updates - Partial metadata updates
     * @returns {Promise<Object>} Updated metadata object
     * @throws {Error} If update fails or ID not found
     */
    async update(id, updates) {
        throw new Error('update() must be implemented by subclass');
    }

    /**
     * Delete metadata by ID
     * @abstract
     * @param {string} id - Metadata identifier
     * @returns {Promise<boolean>} True if deleted successfully
     * @throws {Error} If deletion fails
     */
    async delete(id) {
        throw new Error('delete() must be implemented by subclass');
    }

    // ==================== VALIDATION STATE OPERATIONS ====================

    /**
     * Update validation status
     * @abstract
     * @param {string} id - Metadata identifier
     * @param {string} status - New validation status (ValidationStatus values)
     * @param {Object} options - Additional status update options
     * @param {string} options.by - Person updating status
     * @param {string} options.reason - Reason for status change
     * @param {Date} options.at - Timestamp of status change
     * @returns {Promise<void>}
     */
    async updateValidationStatus(id, status, options = {}) {
        throw new Error('updateValidationStatus() must be implemented by subclass');
    }

    /**
     * Update test statistics
     * @abstract
     * @param {string} id - Metadata identifier
     * @param {Object} statistics - Test statistics object
     * @returns {Promise<void>}
     */
    async updateTestStatistics(id, statistics) {
        throw new Error('updateTestStatistics() must be implemented by subclass');
    }

    /**
     * Add validation comment/note
     * @abstract
     * @param {string} id - Metadata identifier
     * @param {string} content - Comment content (may support HTML/Markdown)
     * @param {string} type - Comment type (e.g., 'progress', 'approval', 'rejection')
     * @returns {Promise<void>}
     */
    async addComment(id, content, type = 'update') {
        throw new Error('addComment() must be implemented by subclass');
    }

    // ==================== FILE ATTACHMENT OPERATIONS ====================

    /**
     * Attach file to metadata entry
     * @abstract
     * @param {string} id - Metadata identifier
     * @param {string} filePath - Path to file to attach
     * @param {Object} options - Attachment options
     * @param {string} options.description - File description
     * @param {string} options.category - File category (e.g., 'report', 'manifest', 'evidence')
     * @returns {Promise<Object>} Attachment info with URL/reference
     */
    async attachFile(id, filePath, options = {}) {
        throw new Error('attachFile() must be implemented by subclass');
    }

    /**
     * List attached files
     * @abstract
     * @param {string} id - Metadata identifier
     * @returns {Promise<Array>} Array of attachment objects
     */
    async listAttachments(id) {
        throw new Error('listAttachments() must be implemented by subclass');
    }

    // ==================== QUERY OPERATIONS ====================

    /**
     * Find metadata entries by criteria
     * @abstract
     * @param {Object} criteria - Search criteria
     * @param {string} criteria.workloadName - Filter by workload name
     * @param {string} criteria.stage - Filter by validation stage
     * @param {string} criteria.status - Filter by validation status
     * @param {Date} criteria.createdAfter - Filter by creation date
     * @param {Date} criteria.createdBefore - Filter by creation date
     * @returns {Promise<Array>} Array of matching metadata objects
     */
    async findByCriteria(criteria) {
        throw new Error('findByCriteria() must be implemented by subclass');
    }

    /**
     * Find the highest validation ID for the same workload and stage
     * @param {string} workloadName - Workload name
     * @param {string} stage - Validation stage
     * @param {string} [excludeValidationId] - Optional validation ID to exclude from results
     * @returns {Promise<string|null>} Highest validation ID or null if none found
     */
    async findLatestValidationId(workloadName, stage, excludeValidationId = null) {
        const path = require('path');
        const fs = require('fs');
        
        try {
            // Build the stage directory path using the project directory
            const projectDir = ValidationContext._getProjectDirectory();
            const stageDir = path.join(projectDir, 'Results', workloadName, stage);
            
            // Check if directory exists
            if (!fs.existsSync(stageDir)) {
                return null;
            }
            
            // Get all subdirectories (validation IDs) 
            const entries = fs.readdirSync(stageDir, { withFileTypes: true });
            let validationIds = entries
                .filter(dirent => dirent.isDirectory())
                .map(dirent => dirent.name)
                .filter(name => /^\d+$/.test(name)) // Only numeric directories
                .map(id => parseInt(id, 10));
            
            // Exclude the specified validation ID if provided
            if (excludeValidationId) {
                validationIds = validationIds.filter(id => id.toString() !== excludeValidationId);
            }
            
            // Sort descending (highest first)
            validationIds.sort((a, b) => b - a);
            
            // Return the highest validation ID found
            if (validationIds.length > 0) {
                return validationIds[0].toString();
            } else {
                return null;
            }
            
        } catch (error) {
            return null;
        }
    }

    /**
     * List all metadata entries (with optional pagination)
     * @abstract
     * @param {Object} options - List options
     * @param {number} options.limit - Maximum number of results
     * @param {number} options.offset - Offset for pagination
     * @param {string} options.sortBy - Field to sort by
     * @param {string} options.sortOrder - Sort order ('asc' or 'desc')
     * @returns {Promise<Object>} Object with items array and pagination info
     */
    async list(options = {}) {
        throw new Error('list() must be implemented by subclass');
    }

    // ==================== WORKFLOW OPERATIONS ====================

    /**
     * Approve validation (set status and create follow-up tasks)
     * @abstract
     * @param {ValidationContext} context - Validation context with metadata and test results
     * @param {Object} options - Approval options
     * @param {string} options.by - Person approving
     * @param {string} options.reason - Approval reason/comments
     * @param {boolean} options.conditional - Whether approval is conditional
     * @param {Array} options.conditions - Conditions for conditional approval
     * @returns {Promise<Object>} Approval result with any created follow-up items
     */
    async approve(context, options = {}) {
        throw new Error('approve() must be implemented by subclass');
    }

    /**
     * Reject validation (set status and close)
     * @abstract
     * @param {ValidationContext} context - Validation context with metadata and test results
     * @param {Object} options - Rejection options
     * @param {string} options.by - Person rejecting
     * @param {string} options.reason - Rejection reason
     * @param {Array} options.issues - List of issues that caused rejection
     * @returns {Promise<Object>} Rejection result
     */
    async reject(context, options = {}) {
        throw new Error('reject() must be implemented by subclass');
    }

    /**
     * Add validation predecessor relationship
     * @abstract
     * @param {string} currentId - Current validation ID
     * @param {string} predecessorId - Predecessor validation ID
     * @returns {Promise<void>}
     */
    async addValidationPredecessor(currentId, predecessorId) {
        throw new Error('addValidationPredecessor() must be implemented by subclass');
    }

    /**
     * Add validation status update with comprehensive comment and attachments
     * @abstract
     * @param {ValidationContext} context - Validation context with metadata and test results
     * @returns {Promise<void>}
     */
    async addValidationStatus(context) {
        throw new Error('addValidationStatus() must be implemented by subclass');
    }

    // ==================== UTILITY METHODS ====================

    /**
     * Check if metadata entry exists
     * @param {string} id - Metadata identifier
     * @returns {Promise<boolean>} True if exists
     */
    async exists(id) {
        try {
            const metadata = await this.getById(id);
            return metadata !== null;
        } catch (error) {
            return false;
        }
    }

    /**
     * Get store type/name
     * @returns {string} Store type identifier
     */
    getType() {
        return this.storeType;
    }

    /**
     * Get store configuration
     * @returns {Object} Configuration object
     */
    getConfig() {
        return { ...this.config };
    }

    /**
     * Validate metadata object structure
     * @param {Object} metadata - Metadata to validate
     * @param {boolean} allowMissingId - Allow missing validationId (for creation)
     * @returns {Object} Validation result with isValid boolean and errors array
     */
    validateMetadata(metadata, allowMissingId = false) {
        const errors = [];
        
        // Required fields
        const requiredFields = ['workloadName', 'stage'];
        if (!allowMissingId) {
            requiredFields.push('validationId');
        }
        
        for (const field of requiredFields) {
            if (!metadata[field]) {
                errors.push(`Missing required field: ${field}`);
            }
        }
        
        // Validate stage value
        const ValidationStage = require('../orchestrators/validation_stage');
        if (metadata.stage && !ValidationStage.isValid(metadata.stage)) {
            errors.push(`Invalid stage value: ${metadata.stage}`);
        }
        
        // Validate status if present
        if (metadata.validation?.status) {
            const ValidationStatus = require('../orchestrators/validation_status');
            if (!ValidationStatus.isValid(metadata.validation.status)) {
                errors.push(`Invalid validation status: ${metadata.validation.status}`);
            }
        }
        
        return {
            isValid: errors.length === 0,
            errors
        };
    }

    /**
     * Initialize store (setup connections, verify configuration, etc.)
     * @abstract
     * @returns {Promise<void>}
     */
    async initialize() {
        // Default implementation - subclasses can override
        logger.debug(`📋 Initializing ${this.storeType}...`);
    }

    /**
     * Cleanup store resources
     * @abstract
     * @returns {Promise<void>}
     */
    async cleanup() {
        // Default implementation - subclasses can override
        logger.debug(`🧹 Cleaning up ${this.storeType}...`);
    }

}

module.exports = ValidationStoreInterface;