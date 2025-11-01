#!/usr/bin/env node

/**
 * List all test cases from Testcases_Item.json
 */

const fs = require('fs');
const path = require('path');

const testCasesPath = path.join(__dirname, '../../specifications/testcases/Testcases_Item.json');
const data = JSON.parse(fs.readFileSync(testCasesPath, 'utf8'));

console.log('📋 Item Test Cases Summary');
console.log('='.repeat(80));

Object.keys(data.testCases).forEach(categoryKey => {
    const categoryMeta = data.categories[categoryKey] || {};
    const categoryName = categoryMeta.displayName || categoryKey.toUpperCase();
    const categoryDesc = categoryMeta.description || 'No description';
    
    console.log(`\n🏷️  ${categoryName}`);
    console.log(`   ${categoryDesc}`);
    console.log('   ' + '-'.repeat(60));
    
    // Sort tests by test number
    const sortedTests = Object.entries(data.testCases[categoryKey]).sort((a, b) => {
        const aNum = a[1].testNumber;
        const bNum = b[1].testNumber;
        const aParts = aNum.split('.').map(n => parseInt(n) || 0);
        const bParts = bNum.split('.').map(n => parseInt(n) || 0);
        
        for (let i = 0; i < Math.max(aParts.length, bParts.length); i++) {
            const aPart = aParts[i] || 0;
            const bPart = bParts[i] || 0;
            if (aPart !== bPart) {
                return aPart - bPart;
            }
        }
        return 0;
    });
    
    sortedTests.forEach(([key, test]) => {
        const group = test.validation?.group || 'N/A';
        const methods = test.validation?.methods ? Object.keys(test.validation.methods).join(', ') : 'None';
        const previewReq = test.requirement?.Preview?.required ? '✅' : '⚠️';
        const gaReq = test.requirement?.GeneralAvailability?.required ? '✅' : '⚠️';
        
        // Check if UX method has description
        const hasUXDesc = test.validation?.methods?.UX?.config?.description ? '📝' : '';
        
        console.log(`   ${test.testNumber.padEnd(8)} ${test.name}`);
        console.log(`      Group: ${group.padEnd(4)} | Methods: ${methods.padEnd(20)} | Preview: ${previewReq} | GA: ${gaReq} ${hasUXDesc}`);
        
        // Show UX description if available
        if (hasUXDesc) {
            const desc = test.validation.methods.UX.config.description;
            const truncatedDesc = desc.length > 80 ? desc.substring(0, 77) + '...' : desc;
            console.log(`      📝 UX: "${truncatedDesc}"`);
        }
    });
});

console.log('\n📊 Summary Statistics:');
console.log('='.repeat(80));

let totalTests = 0;
let uxTests = 0;
let uxWithDesc = 0;
let manifestTests = 0;
let manualTests = 0;

Object.values(data.testCases).forEach(category => {
    Object.values(category).forEach(test => {
        totalTests++;
        if (test.validation?.methods?.UX) {
            uxTests++;
            if (test.validation.methods.UX.config?.description) {
                uxWithDesc++;
            }
        }
        if (test.validation?.methods?.MANIFEST) {
            manifestTests++;
        }
        if (test.validation?.methods?.MANUAL) {
            manualTests++;
        }
    });
});

console.log(`📋 Total Test Cases: ${totalTests}`);
console.log(`🎨 UX Tests: ${uxTests} (${uxWithDesc} with descriptions)`);
console.log(`📄 Manifest Tests: ${manifestTests}`);
console.log(`👤 Manual Tests: ${manualTests}`);
console.log(`📝 UX Guidelines Coverage: ${Math.round(uxWithDesc/uxTests*100)}% of UX tests have descriptions`);