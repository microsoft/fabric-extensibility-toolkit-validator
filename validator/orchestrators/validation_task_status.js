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

        // STEP 1: update validation status information
        const metadata = await this.updateValidationStatus();

        // STEP 2: Generate reports
        await this.generateReports();

        // STEP 3: show validation results
        await this.printValidationStatus();

        // STEP 4: Ask if Metadata status should be updated and act accordingly
        await this.promptAndUpdateMetadata(metadata);

    }

}

module.exports = ValidationTaskStatus;
