/**
 * Validation Status Task
 * Handles retrieving and displaying validation status
 */

const chalk = require('chalk');
const inquirer = require('inquirer');
const ValidationTaskBase = require('./validation_task_base');

class ValidationTaskStatus extends ValidationTaskBase {
    constructor(options = {}) {
        super('Validation Status Check', options);
    }

    async execute() {

        // STEP 1: Recalculate current test statistics
        await this.refreshTestStatistics();

        // STEP 2: update validation status information
        const metadata = await this.updateValidationStatus();

        // STEP 3: Generate reports
        await this.generateReports();

        // STEP 4: show validation results
        await this.printValidationStatus();

        // STEP 5: Ask if Metadata status should be updated and act accordingly
        await this.promptAndUpdateMetadata(metadata);

    }

    /**
     * Refresh test statistics by recalculating from current test files
     * This ensures we have the most up-to-date statistics before displaying status
     */
    async refreshTestStatistics() {
        this.logStep('🔄', 'Refreshing test statistics...');
        try {    
            const summary = await this.validationEngine.getTestStatistics(this.context);
            this.context.testSummary = summary;
            this.logSuccess(
                `Current validation state: ${summary.completedTests}/${summary.totalTests} tests completed (${Math.round((summary.completedTests / summary.totalTests) * 100)}%)`
            )
        } catch (error) {
            this.logError('Failed to refresh test statistics', error);
            throw error;
        }
    }

}

module.exports = ValidationTaskStatus;
