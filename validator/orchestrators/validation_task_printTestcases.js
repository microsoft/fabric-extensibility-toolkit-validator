const ValidationTaskBase = require('./validation_task_base');
const fs = require('fs');
const path = require('path');

/**
 * ValidationTaskPrintTestcases
 * Utility task to read and print all test cases from the spec folder
 * Output format: "# {testNumber} {name}, [{method1}, {method2}, ...]"
 */
class ValidationTaskPrintTestcases extends ValidationTaskBase {
    constructor(options = {}) {
        super('Print Test Cases', options);
        this.testcaseDir = path.join(__dirname, '..', '..', 'specifications', 'testcases');
    }

    /**
     * Execute the print test cases task
     */
    async execute() {
        try {
            console.log('\n' + '='.repeat(80));
            console.log('🔍 TEST CASES DISCOVERY');
            console.log('='.repeat(80) + '\n');

            // Read workload test cases
            await this._printTestCasesFromFile('Testcases_Workload.json', 'WORKLOAD TEST CASES');

            console.log('\n' + '-'.repeat(80) + '\n');

            // Read item test cases
            await this._printTestCasesFromFile('Testcases_Item.json', 'ITEM TEST CASES');

            console.log('\n' + '='.repeat(80));
            console.log('✅ Test case discovery complete');
            console.log('='.repeat(80) + '\n');

        } catch (error) {
            console.error('❌ Error printing test cases:', error.message);
            throw error;
        }
    }

    /**
     * Read and print test cases from a specific file
     * @private
     */
    async _printTestCasesFromFile(filename, headerTitle) {
        const filePath = path.join(this.testcaseDir, filename);

        if (!fs.existsSync(filePath)) {
            console.log(`⚠️ File not found: ${filename}`);
            return;
        }

        console.log(`📋 ${headerTitle}`);
        console.log('-'.repeat(80));

        const fileContent = fs.readFileSync(filePath, 'utf8');
        const testData = JSON.parse(fileContent);

        if (!testData.testCases) {
            console.log(`⚠️ No testCases found in ${filename}`);
            return;
        }

        // Get category metadata
        const categories = testData.categories || {};

        // Process each category
        for (const [categoryKey, tests] of Object.entries(testData.testCases)) {
            const categoryMeta = categories[categoryKey] || {};
            const categoryName = categoryMeta.displayName || categoryKey;
            const categoryDesc = categoryMeta.description || '';

            console.log(`\n📁 Category: ${categoryName}`);
            if (categoryDesc) {
                console.log(`   ℹ️  ${categoryDesc}`);
            }
            console.log('─'.repeat(80));

            // Process each test in the category
            for (const [testKey, testCase] of Object.entries(tests)) {
                const testNumber = testCase.testNumber || testKey;
                const name = testCase.name || 'No name';
                
                // Extract group and validation methods
                const group = this._extractGroup(testCase);
                const methods = this._extractValidationMethods(testCase);
                const methodsStr = methods.length > 0 ? `[${methods.join(', ')}]` : '[No validation methods]';

                // Print in requested format: # {testNumber} {name} [GROUP] [{methods}]
                console.log(`# ${testNumber} ${name} ${group} ${methodsStr}`);
            }
        }
    }

    /**
     * Extract group from a test case
     * @private
     */
    _extractGroup(testCase) {
        if (!testCase.validation || !testCase.validation.group) {
            return '[NO GROUP]';
        }

        return `[${testCase.validation.group}]`;
    }

    /**
     * Extract validation methods from a test case
     * @private
     */
    _extractValidationMethods(testCase) {
        if (!testCase.validation || !testCase.validation.methods) {
            return [];
        }

        // Return all method keys (MANIFEST, MANUAL, LINK, IMAGE, etc.)
        return Object.keys(testCase.validation.methods);
    }
}

module.exports = ValidationTaskPrintTestcases;
