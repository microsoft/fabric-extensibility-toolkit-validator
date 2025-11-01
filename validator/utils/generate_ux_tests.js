#!/usr/bin/env node

/**
 * Update Item Testcases with UX Validation Methods
 * Parses UX_definitions.md and adds UX configuration to matching tests in Testcases_Item.json
 */

const fs = require('fs');
const path = require('path');
const UXDefinitionParser = require('./ux_definition_parser');

// Parse command line arguments
const args = process.argv.slice(2);
const options = {
    uxDefinitions: null,
    itemTestcases: null,
    requirementLevel: null,
    dryRun: false,
};

// Parse arguments
for (let i = 0; i < args.length; i++) {
    switch (args[i]) {
        case '--ux-definitions':
        case '-u':
            options.uxDefinitions = args[++i];
            break;
        case '--item-testcases':
        case '-i':
            options.itemTestcases = args[++i];
            break;
        case '--requirement':
        case '-r':
            options.requirementLevel = args[++i];
            break;
        case '--dry-run':
        case '-d':
            options.dryRun = true;
            break;
        case '--help':
        case '-h':
            showHelp();
            process.exit(0);
        default:
            console.error(`Unknown option: ${args[i]}`);
            showHelp();
            process.exit(1);
    }
}

// Default values
options.uxDefinitions = options.uxDefinitions || path.join(__dirname, '..', '..', 'specifications', 'testcases', 'UX_definitions.md');
options.itemTestcases = options.itemTestcases || path.join(__dirname, '..', '..', 'specifications', 'testcases', 'Testcases_Item.json');

console.log('🔧 Item Testcases UX Validator Updater');
console.log('='.repeat(80));
console.log('UX Definitions:', options.uxDefinitions);
console.log('Item Testcases:', options.itemTestcases);
if (options.requirementLevel) {
    console.log('Filter by Requirement:', options.requirementLevel);
}
if (options.dryRun) {
    console.log('Mode: DRY RUN (no files will be modified)');
}
console.log('='.repeat(80));

// Validate input files exist
if (!fs.existsSync(options.uxDefinitions)) {
    console.error(`❌ Error: UX Definitions file not found: ${options.uxDefinitions}`);
    process.exit(1);
}

if (!fs.existsSync(options.itemTestcases)) {
    console.error(`❌ Error: Item Testcases file not found: ${options.itemTestcases}`);
    process.exit(1);
}

// Read UX definitions file
const uxDefinitionsContent = fs.readFileSync(options.uxDefinitions, 'utf8');

// Read Item Testcases file
console.log('\n📖 Loading Item Testcases...');
const itemTestcases = JSON.parse(fs.readFileSync(options.itemTestcases, 'utf8'));

// Parse UX definitions
console.log('📖 Parsing UX definitions...');
const parser = new UXDefinitionParser();
parser.parseDefinitions(uxDefinitionsContent);

// Get summary
const summary = parser.getSummary();
console.log(`\n✅ Parsed ${summary.total} UX test cases:`);
console.log('   By Requirement:');
console.log(`     - REQUIRED: ${summary.byRequirement.REQUIRED}`);
console.log(`     - OPTIONAL: ${summary.byRequirement.OPTIONAL}`);
console.log(`     - NOT SUPPORTED: ${summary.byRequirement['NOT SUPPORTED']}`);
console.log('   By Category:');
for (const [category, count] of Object.entries(summary.byCategory)) {
    console.log(`     - ${category}: ${count}`);
}

// DEBUG: Show parsed selectors and descriptions
console.log('\n🔍 DEBUG: Parsed CSS selectors and descriptions:');
for (const testCase of parser.testCases) {
    if (testCase.cssSelectors && testCase.cssSelectors.length > 0) {
        const hasDescription = testCase.description && testCase.description.trim() !== '';
        console.log(`   ${testCase.testNumber} - ${testCase.cssSelectors.length} selector(s)${hasDescription ? ' + description' : ''}: ${testCase.cssSelectors.join(', ')}`);
        if (hasDescription) {
            // Show first 100 chars of description
            const truncatedDesc = testCase.description.length > 100 
                ? testCase.description.substring(0, 97) + '...' 
                : testCase.description;
            console.log(`      📝 "${truncatedDesc}"`);
        }
    } else {
        console.log(`   ${testCase.testNumber} - No selectors`);
    }
}

// Apply filters
let uxTestCases = parser.testCases;
if (options.requirementLevel) {
    uxTestCases = parser.filterByRequirement(options.requirementLevel);
    console.log(`\n🔍 Filtered to ${uxTestCases.length} ${options.requirementLevel} test(s)`);
}

// Create mapping of UX test cases by ID for easy lookup
const uxTestCaseMap = new Map();
uxTestCases.forEach(tc => {
    // Extract test number (e.g., "1.3.1" from "1.3.1 Single Ribbon Standard")
    const match = tc.id.match(/^(\d+\.\d+(?:\.\d+)?)/);
    if (match) {
        uxTestCaseMap.set(match[1], tc);
    }
});

console.log(`\n🔍 Matching UX definitions to Item Testcases...`);
let updatedCount = 0;
let skippedCount = 0;
let notFoundCount = 0;

// Iterate through all categories and testcases in Item Testcases
for (const [categoryKey, categoryTests] of Object.entries(itemTestcases.testCases)) {
    for (const [testKey, testCase] of Object.entries(categoryTests)) {
        const testNumber = testCase.testNumber;
        
        // Check if we have UX definition for this test number
        if (uxTestCaseMap.has(testNumber)) {
            const uxTestCase = uxTestCaseMap.get(testNumber);
            
            // Check if test has CSS selectors defined
            if (uxTestCase.cssSelectors && uxTestCase.cssSelectors.length > 0) {
                // Add or update UX method
                if (!testCase.validation) {
                    testCase.validation = { team: "UX", methods: {} };
                }
                if (!testCase.validation.methods) {
                    testCase.validation.methods = {};
                }
                
                // Configure UX - Include cssSelectors and description
                // Remove targetURL and waitFor if they exist
                if (!testCase.validation.methods.UX) {
                    testCase.validation.methods.UX = {};
                }
                
                // Replace entire config with cssSelectors and description
                testCase.validation.methods.UX.config = {
                    cssSelectors: uxTestCase.cssSelectors
                };
                
                // Add description if available from UX definitions
                if (uxTestCase.description && uxTestCase.description.trim() !== '') {
                    testCase.validation.methods.UX.config.description = uxTestCase.description;
                }
                
                // targetURL and waitFor will be provided by validator at runtime
                
                updatedCount++;
                const hasDescription = uxTestCase.description && uxTestCase.description.trim() !== '';
                console.log(`   ✅ ${testNumber} - Updated UX with ${uxTestCase.cssSelectors.length} selector(s)${hasDescription ? ' + description' : ''}`);
            } else {
                skippedCount++;
                console.log(`   ⏭️  ${testNumber} - No UX selectors defined (skipped)`);
            }
        } else {
            notFoundCount++;
            // Test exists in Item Testcases but not in UX definitions (this is normal)
        }
    }
}

console.log(`\n📊 Update Summary:`);
console.log(`   ✅ Updated: ${updatedCount} test(s)`);
console.log(`   ⏭️  Skipped (no UX): ${skippedCount} test(s)`);
console.log(`   ℹ️  Not in UX definitions: ${notFoundCount} test(s)`);

// Write updated file
if (options.dryRun) {
    console.log('\n🔍 DRY RUN - No files were modified');
    console.log('   Run without --dry-run to apply changes');
} else {
    console.log(`\n💾 Writing updated testcases to: ${options.itemTestcases}`);
    
    // Create backup
    const backupPath = options.itemTestcases.replace('.json', `.backup.${Date.now()}.json`);
    fs.copyFileSync(options.itemTestcases, backupPath);
    console.log(`   📋 Backup created: ${backupPath}`);
    
    // Write updated file
    fs.writeFileSync(options.itemTestcases, JSON.stringify(itemTestcases, null, 2), 'utf8');
    console.log(`   ✅ Successfully updated ${updatedCount} test case(s)`);
}

console.log('\n🚀 Next steps:');
console.log('   1. Review the updated Testcases_Item.json');
console.log('   2. Update {{itemEditorURL}} placeholders with actual URLs');
console.log('   3. Run validation with UX methods enabled');
console.log('\nExample validation command:');
console.log(`   node validator/index.js --validate --validationId YOUR_VALIDATION_ID`);

/**
 * Show help message
 */
function showHelp() {
    console.log(`
Item Testcases UX Updater - Add UX validation methods to Item Testcases

This tool parses UX_definitions.md and automatically adds UX configuration
to matching tests in Testcases_Item.json, enabling automated UX validation.

Usage:
  node validator/utils/generate_UX_tests.js [options]

Options:
  -u, --ux-definitions <file>   UX definitions file (default: specifications/testcases/UX_definitions.md)
  -i, --item-testcases <file>   Item testcases file (default: specifications/testcases/Testcases_Item.json)
  -r, --requirement <level>     Filter by requirement level (REQUIRED, OPTIONAL, NOT SUPPORTED)
  -d, --dry-run                 Preview changes without modifying files
  -h, --help                    Show this help message

Examples:
  # Preview what will be updated (recommended first step)
  node validator/utils/generate_ux_tests.js --dry-run

  # Update all matching tests
  node validator/utils/generate_ux_tests.js

  # Update only required tests
  node validator/utils/generate_ux_tests.js --requirement REQUIRED

  # Update with custom files
  node validator/utils/generate_ux_tests.js --ux-definitions path/to/ux.md --item-testcases path/to/items.json

How it works:
  1. Parses UX_definitions.md to extract CSS selectors and descriptions for each test
  2. Matches UX test IDs (e.g., "3.3") to Item Testcase test numbers
  3. Adds UX method with configuration to validation.methods
  4. Updates cssSelectors and description fields (targetURL and waitFor handled by validator)
  5. Preserves existing supportingLink, targetURL, and waitFor from testCase
  6. Creates backup before modifying files (unless --dry-run)
  7. Shows summary of updates, skips, and matches

The UX configuration includes:
  - cssSelectors: Array of CSS selectors from UX definitions
  - description: Test description from UX definitions (if available)

Note: targetURL, waitFor, and supportingLink are NOT updated - they are preserved 
from the existing test case or handled by the UX validator at runtime.
`);
}

