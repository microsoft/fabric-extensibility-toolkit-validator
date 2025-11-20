/**
 * Validation Status Constants
 * Defines all possible validation-level status values (for overall workload certification)
 * Different from TestStatus which is for individual test results
 */

class ValidationStatus {
    /**
     * Validation complete - workload approved for publication
     */
    static APPROVED = 'APPROVED';

    
    /**
     * Validation complete - workload approved conditionally (alias)
     */
    static APPROVED_WITH_CONDITIONS = 'APPROVED_WITH_CONDITIONS';
    
    /**
     * Validation complete - workload approved with exceptions (requires special authorization)
     */
    static APPROVED_WITH_EXCEPTION = 'APPROVED_WITH_EXCEPTION';
    
    /**
     * Validation complete - workload rejected/not approved
     */
    static REJECTED = 'REJECTED';
    
    /**
     * Validation in progress - preliminary/incomplete
     */
    static IN_PROGRESS = 'IN_PROGRESS';
    
    /**
     * Validation not started
     */
    static PENDING = 'PENDING';
    
    
    /**
     * Get all valid validation status values
     * @returns {string[]} Array of all valid status values
     */
    static getAllStatuses() {
        return [
            ValidationStatus.APPROVED,
            ValidationStatus.APPROVED_WITH_CONDITIONS,
            ValidationStatus.APPROVED_WITH_EXCEPTION,
            ValidationStatus.REJECTED,
            ValidationStatus.IN_PROGRESS,
            ValidationStatus.PENDING
        ];
    }
    
    /**
     * Check if a validation status value is valid
     * @param {string} status - Status value to check
     * @returns {boolean} True if valid status
     */
    static isValid(status) {
        return ValidationStatus.getAllStatuses().includes(status);
    }
    
    /**
     * Get status icon for reports
     * @param {string} status - Status value
     * @returns {string} Unicode icon for the status
     */
    static getIcon(status) {
        const icons = ValidationStatus.getAllIcons()
        return icons[status] || '❓';
    }


    /**
     * Get all status icons
     * @returns {Object} Map of status to icon
     */
    static getAllIcons() {
        return {
            [ValidationStatus.APPROVED]: '✅',
            [ValidationStatus.APPROVED_WITH_CONDITIONS]: '⚠️',
            [ValidationStatus.APPROVED_WITH_EXCEPTION]: '⚠️',
            [ValidationStatus.REJECTED]: '❌',
            [ValidationStatus.IN_PROGRESS]: '🔄',
            [ValidationStatus.PENDING]: '⏭️',
        };
    }
    
    /**
     * Get status icon for reports
     * @param {string} status - Status value
     * @returns {string} Unicode icon for the status
     */
    static getDisplayText(status) {
        const texts = ValidationStatus.getAllDisplayTexts()
        return texts[status] || 'Unknown';
    }


    /**
     * Get all status icons
     * @returns {Object} Map of status to icon
     */
    static getAllDisplayTexts() {
        return {
            [ValidationStatus.APPROVED]: 'Approved',
            [ValidationStatus.APPROVED_WITH_CONDITIONS]: 'Approved with Conditions',
            [ValidationStatus.APPROVED_WITH_EXCEPTION]: 'Approved with Exception',
            [ValidationStatus.REJECTED]: 'Rejected',
            [ValidationStatus.IN_PROGRESS]: 'In Progress',
            [ValidationStatus.PENDING]: '⏭️',
        };
    }

    st

    /**
     * Get chalk color function for status (for console output)
     * @param {string} status - Status value
     * @returns {Function} Chalk color function
     */
    static getStatusColor(status) {
        const chalk = require('chalk');
        
        switch (status) {
            case ValidationStatus.APPROVED:
                return chalk.green;
            case ValidationStatus.APPROVED_WITH_CONDITIONS:
                return chalk.yellow;
            case ValidationStatus.APPROVED_WITH_EXCEPTION:
                return chalk.magenta;
            case ValidationStatus.REJECTED:
                return chalk.red;
            case ValidationStatus.IN_PROGRESS:
                return chalk.cyan;
            case ValidationStatus.PENDING:
                return chalk.gray;
            default:
                return chalk.white;
        }
    }
    
    /**
     * Check if status indicates approval (full or conditional)
     * @param {string} status - Status value
     * @returns {boolean} True if approved
     */
    static isApproved(status) {
        return [
            ValidationStatus.APPROVED,
            ValidationStatus.APPROVED_WITH_CONDITIONS,
            ValidationStatus.APPROVED_WITH_EXCEPTION
        ].includes(status);
    }
    
    /**
     * Check if status indicates full approval (no conditions)
     * @param {string} status - Status value
     * @returns {boolean} True if fully approved
     */
    static isFullyApproved(status) {
        return [
            ValidationStatus.APPROVED
        ].includes(status);
    }
    
    /**
     * Check if status indicates approved with conditions
     * @param {string} status - Status value
     * @returns {boolean} True if approved with conditions
     */
    static isApprovedWithConditions(status) {
        return [
            ValidationStatus.APPROVED_WITH_CONDITIONS
        ].includes(status);
    }


    /**
     * Check if status indicates approved with exception
     * @param {string} status - Status value
     * @returns {boolean} True if approved with exception
     */
    static isApprovedWithException(status) {
        return [
            ValidationStatus.APPROVED_WITH_EXCEPTION
        ].includes(status);
    }
    
    /**
     * Check if status indicates rejection
     * @param {string} status - Status value
     * @returns {boolean} True if rejected
     */
    static isRejected(status) {
        return [
            ValidationStatus.REJECTED,
        ].includes(status);
    }
    
    /**
     * Check if validation is complete (approved, conditionally approved, or rejected)
     * @param {string} status - Status value
     * @returns {boolean} True if validation is complete
     */
    static isComplete(status) {
        return ValidationStatus.isApproved(status) || ValidationStatus.isRejected(status);
    }
    
    /**
     * Check if validation is in progress or pending
     * @param {string} status - Status value
     * @returns {boolean} True if validation is not complete
     */
    static isIncomplete(status) {
        return [
            ValidationStatus.IN_PROGRESS,
            ValidationStatus.PENDING
        ].includes(status);
    }
    
    /**
     * Get report type label based on status
     * @param {string} status - Status value
     * @returns {string} Report type label
     */
    static getReportType(status) {
        if (ValidationStatus.isComplete(status)) {
            return '✅ Final';
        }
        return '⚠️ Preliminary';
    }
    
    /**
     * Get report disclaimer based on status
     * @param {string} status - Status value
     * @returns {Object} Disclaimer object with type, title, and message
     */
    static getReportDisclaimer(status, validation) {
        if (ValidationStatus.isFullyApproved(status)) {
            return {
                type: 'TIP',
                icon: ValidationStatus.getIcon(status),
                title: 'FINAL REPORT - APPROVED',
                message: 'This workload has been validated and **APPROVED** for publication.'
            };
        }
        
        if (ValidationStatus.isApprovedWithConditions(status)) {
            return {
                type: 'WARNING',
                icon: ValidationStatus.getIcon(status),
                title: 'FINAL REPORT - CONDITIONAL APPROVAL',
                message: 'This workload has been **CONDITIONALLY APPROVED** for publication.\n\nMinor issues identified require attention but do not block publication.'
            };
        }
        
        if (ValidationStatus.isApprovedWithException(status)) {
            return {
                type: 'WARNING',
                icon: ValidationStatus.getIcon(status),
                title: 'FINAL REPORT - APPROVED WITH EXCEPTION',
                message: 'This workload has been validated and **APPROVED WITH EXCEPTION** for publication.\n\nSignificant issues were identified but have been accepted under special authorization. See exception details below.'
            };
        }
        
        if (ValidationStatus.isRejected(status)) {
            const partial = validation.testStatistics.pendingTests > 0;
            return {
                type: 'CAUTION',
                icon: ValidationStatus.getIcon(status),
                title: `FINAL REPORT - NOT APPROVED ${partial ? '- (Partial tested)' : ''}`,
                message: `This workload has been ${partial ? 'partially ' : ''}validated but **NOT APPROVED** for publication.\n\nPlease review the failed tests and action items below.`
            };
        }
        
        return {
            type: 'WARNING',
            icon: ValidationStatus.getIcon(status),
            title: 'PRELIMINARY REPORT',
            message: 'This is a preliminary validation report. The validation is not yet complete.\n\nResults may change as additional tests are executed and completed.\n\n**This report should not be used for final certification decisions.**'
        };
    }
}

module.exports = ValidationStatus;
