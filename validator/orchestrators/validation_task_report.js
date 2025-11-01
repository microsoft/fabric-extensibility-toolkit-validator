/**
 * Validation Report Generation Task
 * Handles generating Markdown and PDF validation reports
 */

const chalk = require('chalk');
const ValidationTaskBase = require('./validation_task_base');
const ReportGenerator = require('../report/report_generator');

class ValidationTaskGenerateReport extends ValidationTaskBase {
    constructor(options = {}) {
        super('Validation Report Generation', options);
        this.reportGenerator = new ReportGenerator();
    }

    async execute() {
        try {
            // Determine if this is a final report based on validation status
            const metadata = await this.context.getMetadata();
            const isFinal = !metadata.validation?.status === 'IN_PROGRESS';
            
            this.logStep('📄', 'Generating reports')
            await this.createReports(isFinal);
        } catch (error) {
            this.logError('Report generation failed', error);
            throw error;
        }
    }
}

module.exports = ValidationTaskGenerateReport;
