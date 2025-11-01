


/**
 * Validation Stage Constants
 * Defines all possible publishing stages for Microsoft Fabric workloads
 */

class ValidationStage {
    /**
     * Preview stage - Public Preview publication
     */
    static PREVIEW = 'Preview';

    /**
     * General Availability stage - Production GA publication
     */
    static GENERAL_AVAILABILITY = 'GeneralAvailability';

    /**
     * Alias for Preview stage
     */
    static PUBLIC_PREVIEW = 'Preview';

    /**
     * Alias for General Availability
     */
    static GA = 'GeneralAvailability';

    /**
     * Get all valid stage values
     * @returns {string[]} Array of all valid stage values
     */
    static getAllStages() {
        return [
            ValidationStage.PREVIEW,
            ValidationStage.GENERAL_AVAILABILITY
        ];
    }

    /**
     * Check if a stage value is valid
     * @param {string} stage - Stage value to check
     * @returns {boolean} True if valid stage
     */
    static isValid(stage) {
        return ValidationStage.getAllStages().includes(stage);
    }

    /**
     * Normalize stage value (handles various input formats)
     * @param {string} stage - Stage value to normalize
     * @returns {string} Normalized stage value
     */
    static normalize(stage) {
        if (!stage) return ValidationStage.PREVIEW;
        
        const normalized = stage.replace(/\s+/g, '').toLowerCase();
        
        if (normalized.includes('preview') || normalized.includes('publicpreview')) {
            return ValidationStage.PREVIEW;
        }
        
        if (normalized.includes('ga') || normalized.includes('generalavailability') || 
            normalized.includes('general') || normalized.includes('availability')) {
            return ValidationStage.GENERAL_AVAILABILITY;
        }
        
        return stage;
    }

    /**
     * Get stage icon for reports
     * @param {string} stage - Stage value
     * @returns {string} Unicode icon for the stage
     */
    static getIcon(stage) {
        const icons = {
            [ValidationStage.PREVIEW]: '🔬',
            [ValidationStage.GENERAL_AVAILABILITY]: '🚀',
        };
        return icons[ValidationStage.normalize(stage)] || '📦';
    }

    /**
     * Get all stage icons
     * @returns {Object} Map of stage to icon
     */
    static getAllIcons() {
        return {
            [ValidationStage.PREVIEW]: '🔬',
            [ValidationStage.GENERAL_AVAILABILITY]: '🚀',
        };
    }

    /**
     * Get chalk color function for stage (for console output)
     * @param {string} stage - Stage value
     * @returns {Function} Chalk color function
     */
    static getStageColor(stage) {
        const chalk = require('chalk');
        const normalized = ValidationStage.normalize(stage);
        
        switch (normalized) {
            case ValidationStage.PREVIEW:
                return chalk.cyan;
            case ValidationStage.GENERAL_AVAILABILITY:
                return chalk.green;
            default:
                return chalk.white;
        }
    }

    /**
     * Check if stage is Preview
     * @param {string} stage - Stage value
     * @returns {boolean} True if Preview stage
     */
    static isPreview(stage) {
        return ValidationStage.normalize(stage) === ValidationStage.PREVIEW;
    }

    /**
     * Check if stage is General Availability
     * @param {string} stage - Stage value
     * @returns {boolean} True if GA stage
     */
    static isGeneralAvailability(stage) {
        return ValidationStage.normalize(stage) === ValidationStage.GENERAL_AVAILABILITY;
    }

    /**
     * Get display name for stage
     * @param {string} stage - Stage value
     * @returns {string} Human-readable stage name
     */
    static getDisplayName(stage) {
        const normalized = ValidationStage.normalize(stage);
        
        switch (normalized) {
            case ValidationStage.PREVIEW:
                return 'Public Preview';
            case ValidationStage.GENERAL_AVAILABILITY:
                return 'General Availability';
            default:
                return stage;
        }
    }

    /**
     * Get stage description
     * @param {string} stage - Stage value
     * @returns {string} Stage description
     */
    static getDescription(stage) {
        const normalized = ValidationStage.normalize(stage);
        
        switch (normalized) {
            case ValidationStage.PREVIEW:
                return 'Early access release for testing and feedback. May have limited features or known issues.';
            case ValidationStage.GENERAL_AVAILABILITY:
                return 'Full production release with complete feature set and support.';
            default:
                return 'Unknown publishing stage';
        }
    }

    /**
     * Get stage requirements summary
     * @param {string} stage - Stage value
     * @returns {Object} Requirements object with title and items
     */
    static getRequirements(stage) {
        const normalized = ValidationStage.normalize(stage);
        
        if (normalized === ValidationStage.PREVIEW) {
            return {
                title: 'Preview Stage Requirements',
                items: [
                    'Core functionality must be operational',
                    'Basic documentation provided',
                    'Known issues documented',
                    'Support plan in place',
                    'Preview disclaimer displayed to users'
                ]
            };
        }
        
        if (normalized === ValidationStage.GENERAL_AVAILABILITY) {
            return {
                title: 'General Availability Requirements',
                items: [
                    'All core and advanced features complete',
                    'Comprehensive documentation',
                    'All critical and high severity issues resolved',
                    'Full production support available',
                    'Performance and scale validated',
                    'Security and compliance verified'
                ]
            };
        }
        
        return {
            title: 'Unknown Stage Requirements',
            items: []
        };
    }
}

module.exports = ValidationStage;