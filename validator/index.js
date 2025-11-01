#!/usr/bin/env node

/**
 * Fabric Workload Validator - Main CLI Orchestrator
 * 
 * Task-based architecture for Microsoft Fabric workload validation.
 * Each operation (validate, approve, reject, status) is handled by a dedicated task class.
 * 
 * Usage:
 *   node validator/index.js --validationId 1234567
 *   node validator/index.js --workload "Publisher.Workload" --stage Preview
 *   node validator/index.js --resume "./Results/Publisher.Workload/Preview/1234567"
 *   node validator/index.js --reject --validationId 1817519 --reason "Critical failures"
 *   node validator/index.js --approve --validationId 1817519
 *   node validator/index.js --status --validationId 1817519
 *   node validator/index.js --print-testcases
 */

const { Command } =  require('commander');
const chalk = require('chalk');
const config = require('./config');

// Import task classes
const { 
    ValidationTaskTest,
    ValidationTaskStatus, 
    ValidationTaskGenerateReport,
    ValidationTaskPrintTestcases
} = require('./orchestrators');

/**
 * CLI Setup
 */
const program = new Command();

program
    .name('fabric-extensibility-toolkit-validator')
    .description('Microsoft Fabric Workload Tester')
    .version('1.0.0');

program
    .option('--workload-name <name>', 'Workload name (e.g., Publisher.Workload) needs to be used with --workload-stage')
    .option('--workload-stage <stage>', 'Specify the validation stage (PublicPreview, GeneralAvailability)')
    .option('--print-testcases', 'Print all test cases from spec folder')
    .option('--skipInteractiveTests', 'Skip interactive tests', config.validation.skipInteractiveTestsDefault)
    .option('--skipPassedTests', 'Skip tests that have already passed', config.validation.skipPassedTestsDefault)
    .option('--skipUpdates', 'Skip all update tasks - mainly for debug purposes', false)
    .parse(process.argv);

const options = program.opts();


/**
 * Main execution
 */
async function main() {
    try {

        // Handle print-testcases utility (doesn't need validation ID or workload)
        if (options.printTestcases) {
            const task = new ValidationTaskPrintTestcases();
            await task.execute();
            return;
        }

        // Validate input for regular validation workflow
        if (!options.workloadName) {
            console.error(chalk.red('\n❌ Error: Please provide:'));
            console.error(chalk.yellow('  --workload-name <name>       - Workload name (e.g., Publisher.Workload)'));
            console.error(chalk.yellow('  --workload-stage <stage>     - Validation stage (Preview, GeneralAvailability) [optional, defaults to Preview]\n'));
            console.error(chalk.cyan('Utilities:'));
            console.error(chalk.yellow('  --print-testcases      - List all test cases from spec folder\n'));
            console.error(chalk.cyan('Examples:'));
            console.error(chalk.white('  node validator/index.js --workload-name "Publisher.Workload" --workload-stage Preview'));
            console.error(chalk.white('  node validator/index.js --workload-name "Publisher.Workload"'));
            process.exit(1);
        } else {
            
            // Set default stage if not provided
            if (!options.workloadStage) {
                options.workloadStage = config.validation.defaultStage;
                console.log(chalk.blue(`ℹ️ Using default validation stage: ${options.workloadStage}`));
            }
            
            let task;
            let taskError = null;
            
            try {
                if (options.test) {
                    task = new ValidationTaskTest(options);
                } else if (options.report){
                    task = new ValidationTaskGenerateReport(options);
                } else if (options.printTestcases) {
                    task = new ValidationTaskPrintTestcases(options);
                } else {
                    //default is validate
                    task = new ValidationTaskTest(options);
                }

                if (task) {
                    await task.run();
                }

            } catch (error) {
                taskError = error;
                console.error(chalk.red.bold(`\n❌ Error: ${error.message}\n`));
                if (process.env.DEBUG) {
                    console.error(error.stack);
                }
            } finally {
                // Always cleanup browser manager
                try {
                    const BrowserManager = require('./utils/browser_manager');
                    const browserManager = new BrowserManager();
                    await browserManager.close();
                    console.log('🔄 Browser cleaned up successfully');
                } catch (cleanupError) {
                    console.warn('⚠️ Browser cleanup warning:', cleanupError.message);
                }
                
                // Exit with error if task failed
                if (taskError) {
                    process.exit(1);
                }
            }
        }

    } catch (error) {
        console.error(chalk.red.bold('\n❌ Fatal Error:'), error.message);
        if (process.env.DEBUG) {
            console.error(error.stack);
        }
        
        // Final emergency browser cleanup (if the finally block didn't run)
        try {
            const BrowserManager = require('./utils/browser_manager');
            const browserManager = new BrowserManager();
            await browserManager.close(true); // Force close
        } catch (cleanupError) {
            // Ignore cleanup errors in fatal error handler
        }
        
        process.exit(1);
    }
}

// Run if called directly
if (require.main === module) {
    main();
}
