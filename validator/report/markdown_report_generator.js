/**
 * Markdown Report Generator
 * Creates a single comprehensive report combining workload and item validation results
 * Format: {WorkloadName}-{Stage}-Validation_Report.md
 */

const fs = require('fs').promises;
const path = require('path');
const ValidationContext = require('../orchestrators/validation_context');
const ValidationStatus = require('../orchestrators/validation_status');
const TestStatus = require('../validators/test_status');
const logger = require('../utils/logger');
const config = require('../config');

class MarkdownReportGenerator {

    constructor() {
    }

    /**
     * Generate consolidated report for a workload
     * @param {ValidationContext} context - ValidationContext object
     * @returns {Promise<string>} - Path to generated report
     */
    async generateConsolidatedReport(context) {
        try {
            logger.debug(`📊 Generating report for: ${context.toString()}`);
    
            
            // Find validation files using centralized naming helper
            const workloadTests = await context.getWorkloadTests();
            const itemsTests = await context.getAllItemTests();

            if (!workloadTests || workloadTests.length === 0) {
                throw new Error('No workload validation file found in directory');
            }
            
            // Extract workload name and stage
            const metadata = await context.getMetadata() || {};            

            // Generate report content
            let markdown = this.generateHeader(metadata);

            // Add executive summary
            markdown += this.generateExecutiveSummary(metadata);

            // Add failed tests overview (only if there are failed tests)
            markdown += this.generateFailedTestsOverview(workloadTests, itemsTests, metadata.stage);

            // Add workload section
            markdown += this.generateWorkloadSection(workloadTests, metadata.stage);
            
            // Add item sections - itemsTests is a dictionary (itemName -> itemTest)
            for (const [itemName, itemTests] of Object.entries(itemsTests)) {
                markdown += this.generateItemSection(itemName, itemTests, metadata.stage);
            }
            
            // Add footer
            markdown += this.generateFooter();
            
            // Determine output filename
            const outputPath = context.writeReport("md", markdown)
            
            return outputPath;
            
        } catch (error) {
            console.error(`❌ Consolidated report generation failed: ${error.message}`);
            throw error;
        }
    }

    /**
     * Load JSON file
     */
    async loadJson(jsonPath) {
        const content = await fs.readFile(jsonPath, 'utf8');
        return JSON.parse(content);
    }

    /**
     * Extract workload name from path
     */
    extractWorkloadName(resultsDir) {
        // Convert to absolute path first
        const absPath = path.resolve(resultsDir);
        const parts = absPath.split(path.sep);
        
        // Find Results folder index
        const idx = parts.findIndex(p => p === 'Results');
        if (idx >= 0 && parts[idx + 1]) {
            return parts[idx + 1];
        }
        
        // Fallback: try to find workload name from directory structure
        // Look for pattern: .../Results/{workload}/{stage}/{validationId}
        if (parts.length >= 3) {
            // Take third from last if we're in a deep structure
            return parts[parts.length - 3] !== 'Results' ? parts[parts.length - 3] : 'Unknown';
        }
        
        return 'Unknown';
    }

    /**
     * Extract stage from path
     */
    extractStage(resultsDir) {
        // Convert to absolute path first
        const absPath = path.resolve(resultsDir);
        const parts = absPath.split(path.sep);
        
        // Find Results folder index
        const idx = parts.findIndex(p => p === 'Results');
        if (idx >= 0 && parts[idx + 2]) {
            return parts[idx + 2];
        }
        
        // Fallback: try to find stage from directory structure
        if (parts.length >= 2) {
            // Take second from last if we're in a deep structure
            return parts[parts.length - 2];
        }
        
        return 'Unknown';
    }

    /**
     * Generate report header
     */
    generateHeader(metadata) {
        const workloadName = metadata.workloadName;
        const stage = metadata.stage;
        const date = metadata.validationDate 
            ? new Date(metadata.validationDate).toLocaleDateString('en-US', { 
                year: 'numeric', month: 'long', day: 'numeric', 
                hour: '2-digit', minute: '2-digit' 
              })
            : new Date().toLocaleDateString('en-US', { 
                year: 'numeric', month: 'long', day: 'numeric', 
                hour: '2-digit', minute: '2-digit' 
              });
        
        let md = `# ${workloadName} - ${stage} Validation Report\n\n`;
        
        // Get validation status from metadata.validation.status
        const validationStatus = metadata.validation?.status || ValidationStatus.IN_PROGRESS;
        
        // Get disclaimer from ValidationStatus class
        const disclaimer = ValidationStatus.getReportDisclaimer(validationStatus, metadata.validation);
        const isComplete = ValidationStatus.isComplete(validationStatus);
        
        // Add disclaimer banner
        md += `> [!${disclaimer.type}]\n`;
        md += `> ### ${disclaimer.icon} ${disclaimer.title}\n`;
        md += `>\n`;
        const disclaimerLines = disclaimer.message.split('\n');
        disclaimerLines.forEach(line => {
            md += `> ${line}\n`;
        });
        md += '\n';
        
        md += ` - **Validation Date:** ${date}\n`;
        md += ` - **Report Type:** ${ValidationStatus.getReportType(validationStatus)}\n`;
        md += ` - **Workload:** ${workloadName}\n`;
        md += ` - **Stage:** ${stage}\n`;
        if (metadata.publisher) {
            md += ` - **Publisher:** ${metadata.publisher}\n`;
        }
        
        if (metadata.validationId) {
            md += ` - **Validation ID:** #${metadata.validationId}\n`;
        }
        
        if (isComplete) {
            md += ` - **Status:** ${ValidationStatus.getIcon(validationStatus)} ${ValidationStatus.getDisplayText(validationStatus)}\n`;
            
            // Add validation reason if available
            if (metadata.validation?.reason) {
                md += ` - **Reason:** ${metadata.validation.reason}\n`;
            }
        }
        
        md += '\n---\n\n';
        
        return md;
    }

    /**
     * Generate executive summary
     */
    generateExecutiveSummary(metadata) {

        const testStats = metadata.validation?.testStatistics || {};
        
        let md = '## Executive Summary\n\n';
               
        // Use statistics from metadata (already calculated by validation engine)
        const totalTests = testStats.totalTests || 0;
        const passedTests = testStats.passedTests || 0;
        const failedTests = testStats.failedTests || 0;
        const warningTests = testStats.warningTests || 0;
        const pendingTests = testStats.pendingTests || 0;
        const ignoredTests = testStats.ignoredTests || 0;
        const passRate = testStats.passRate || 0;
        const compliancePercentage = testStats.compliancePercentage || 0;
        const completionPercentage = testStats.completionPercentage || 0;
        
        // Overall status
        const overallStatus = failedTests > 0 ? TestStatus.FAIL : (warningTests > 0 ? TestStatus.WARNING : TestStatus.PASS);
        const statusIcon = TestStatus.getIcon(overallStatus);
        md += `**Overall Status:** ${statusIcon} ${overallStatus}\n\n`;

        md += '| Metric | Count |\n';
        md += '|--------|-------|\n';
        md += `| Total Tests | ${totalTests} |\n`;
        md += `| ${TestStatus.getIcon(TestStatus.PASS)} Passed | ${passedTests} |\n`;
        md += `| ${TestStatus.getIcon(TestStatus.FAIL)} Failed | ${failedTests} |\n`;
        md += `| ${TestStatus.getIcon(TestStatus.WARNING)} Warnings | ${warningTests} |\n`;
        md += `| ${TestStatus.getIcon(TestStatus.PENDING)} Pending | ${pendingTests} |\n`;
        md += `| ${TestStatus.getIcon(TestStatus.IGNORED)} Ignored | ${ignoredTests} |\n`;
        md += `| **Pass Rate** | **${passRate}%** |\n`;
        md += `| **Compliance** | **${compliancePercentage}%** |\n`;
        md += `| **Progress** | **${completionPercentage}%** |\n\n`;
        

        
        // Breakdown by component (using breakdown from testStatistics)
        md += '### Validation Components\n\n';
        
        // Workload breakdown
        if (testStats.workload) {
            const ws = testStats.workload;
            const ignoredCount = ws.ignoredTests || 0;
            md += `- **Workload Validation:** ${ws.totalTests} tests (${ws.passedTests} passed, ${ws.failedTests} failed, ${ws.warningTests} warnings,  ${ignoredCount} ignored, ${ws.pendingTests} pending)\n`;
        }
        
        // Item breakdowns
        if (testStats.items && Object.keys(testStats.items).length > 0) {
            for (const [itemName, itemStats] of Object.entries(testStats.items)) {
                const ignoredCount = itemStats.ignoredTests || 0;
                md += `- **Item: ${itemName}:** ${itemStats.totalTests} tests (${itemStats.passedTests} passed, ${itemStats.failedTests} failed, ${itemStats.warningTests} warnings, ${ignoredCount} ignored, ${itemStats.pendingTests} pending)\n`;
            }
        }
        
        md += '\n---\n\n';
        
        return md;
    }


    /**
     * Generate workload validation section
     */
    generateWorkloadSection(workloadData, stage) {
        let md = '## Workload Validation Results\n\n';
        
        const testCases = workloadData.testCases || {};
        
        // Group tests by category
        for (const category in testCases) {
            md += `### ${this.formatCategoryName(category)}\n\n`;
            
            const tests = testCases[category];
            for (const testKey in tests) {
                const test = tests[testKey];
                const anchor = `workload-${test.testNumber.replace(/\./g, '')}`;
                md += this.generateTestEntry(test, stage, anchor, 'workload');
            }
        }
        
        return md;
    }

    /**
     * Generate item validation section
     */
    generateItemSection(itemName, itemData, stage) {
        
        let md = `## Item Validation: ${itemName}\n\n`;
        
        const testCases = itemData.testCases || {};
        
        // Group tests by category
        for (const category in testCases) {
            md += `### ${this.formatCategoryName(category)}\n\n`;
            
            const tests = testCases[category];
            for (const testKey in tests) {
                const test = tests[testKey];
                const anchor = `item-${itemName.replace(/\./g, '')}-${test.testNumber.replace(/\./g, '')}`;
                md += this.generateTestEntry(test, stage, anchor, 'item');
            }
        }
        
        return md;
    }

    /**
     * Generate single test entry
     */
    generateTestEntry(test, stage, anchor = null, testType = 'workload') {
        const statusIcon = TestStatus.getIcon(test.status);
        const testNumber = test.testNumber || '';
        const testName = test.name || test.description || 'Test';
        
        // Use standard Markdown heading - the converter will auto-generate anchors
        let md = `#### ${testNumber} - ${testName}\n\n`;

        // Determine Required Status based on stage
        const stageConfig = test.requirement?.[stage] || {};
        const isRequired = stageConfig.required === true; // Only required if explicitly set to true
        const requiredStatus = isRequired ? '✅ Required' : '⚠️ Optional';

        // Overall Status
        md += `**Status:** ${statusIcon} ${test.status}\n`;
        md += `**Required:** ${requiredStatus}\n`;
        
        // Add link to public documentation
        const testNumberForLink = testNumber.replace(/\./g, '');
        
        md += `**Documentation:** [Testcase ${testNumber}](${
            testType === 'workload' ? 
            config.reports.documentationLinks.workload: 
            config.reports.documentationLinks.item}#${testNumberForLink})\n`;

                // Add description if available
        if (test.description && test.description.trim() !== '') {
            md += `**Description:**\n\n`;
            md += `${test.description}\n\n`;
        }

        
        // Get the validation methods used
        const validation = test.validation || {};
        const methods = validation.methods || {};
        
        // If there are validation methods, show details for each
        if (Object.keys(methods).length > 0) {
            
            for (const methodName in methods) {
                const methodData = methods[methodName];
                const result = methodData.result || {};
                const config = methodData.config || {};
                
                // Method header
                md += `##### ${methodName} Validator\n\n`;
                
                // Configuration info if available
                if (config.field) {
                    md += `**Field:** \`${config.field}\`\n\n`;
                }

                const methodStatus = result.status || TestStatus.PENDING;
                
                // Method status
                const methodStatusIcon = TestStatus.getIcon(methodStatus);
                md += `**Status:** ${methodStatusIcon} ${methodStatus}\n\n`;
                
                // Value
                if (result.extractedValue && result.extractedValue.trim() !== '') {
                    md += `**Value:** ${this.truncateText(result.extractedValue, 300)}\n\n`;
                }
                
                // Findings (array)
                if (result.findings && Array.isArray(result.findings) && result.findings.length > 0) {
                    md += `**Findings:**\n`;
                    result.findings.forEach(finding => {
                        if (finding && finding.trim() !== '') {
                            md += `- ${finding}\n`;
                        }
                    });
                    md += `\n`;
                }
                
                // Actions Required (handle both array and legacy string)
                if (result.actionsRequired && Array.isArray(result.actionsRequired) && result.actionsRequired.length > 0) {
                    md += `**Actions Required:**\n`;
                    result.actionsRequired.forEach(action => {
                        md += `- ${action}\n`;
                    });
                    md += `\n`;
                }
                
                // Separator between methods
                if (Object.keys(methods).length > 1) {
                    md += `\n`;
                }
            }
        }
        
        md += '---\n\n';
        
        return md;
    }

    /**
     * Format category name
     */
    formatCategoryName(category) {
        return category
            .replace(/([A-Z])/g, ' $1')
            .replace(/^./, str => str.toUpperCase())
            .trim();
    }

    /**
     * Truncate text
     */
    truncateText(text, maxLength) {
        if (!text || text.length <= maxLength) return text;
        return text.substring(0, maxLength) + '...';
    }

    /**
     * Generate failed tests overview section
     * Only included if there are failed tests
     * Organizes failed tests by source (Workload and Items)
     */
    generateFailedTestsOverview(workloadTests, itemsTests, stage) {
        // Group failed tests by source
        const failedBySource = {};
        let totalFailed = 0;

        // Collect failed tests from workload
        if (workloadTests && workloadTests.testCases) {
            const workloadFailed = [];
            for (const category in workloadTests.testCases) {
                const tests = workloadTests.testCases[category];
                for (const testNumber in tests) {
                    const test = tests[testNumber];
                    if (test.status === TestStatus.FAIL) {
                        // Generate slug from the actual heading text
                        const statusIcon = TestStatus.getIcon(test.status);
                        const testName = test.name || test.description || 'Test';
                        const headingText = `${statusIcon} ${testNumber} - ${testName}`;
                        const anchor = this.generateSlug(headingText);
                        
                        workloadFailed.push({
                            test: test,
                            anchor: anchor
                        });
                        totalFailed++;
                    }
                }
            }
            if (workloadFailed.length > 0) {
                failedBySource['Workload'] = workloadFailed;
            }
        }

        // Collect failed tests from items
        if (itemsTests) {
            for (const [itemName, itemTests] of Object.entries(itemsTests)) {
                if (itemTests && itemTests.testCases) {
                    const itemFailed = [];
                    for (const category in itemTests.testCases) {
                        const tests = itemTests.testCases[category];
                        for (const testNumber in tests) {
                            const test = tests[testNumber];
                            if (test.status === TestStatus.FAIL) {
                                // Generate slug from the actual heading text
                                const statusIcon = TestStatus.getIcon(test.status);
                                const testName = test.name || test.description || 'Test';
                                const headingText = `${statusIcon} ${testNumber} - ${testName}`;
                                const anchor = this.generateSlug(headingText);
                                
                                itemFailed.push({
                                    test: test,
                                    anchor: anchor
                                });
                                totalFailed++;
                            }
                        }
                    }
                    if (itemFailed.length > 0) {
                        failedBySource[itemName] = itemFailed;
                    }
                }
            }
        }

        // Only generate section if there are failed tests
        if (totalFailed === 0) {
            return '';
        }

        let md = '## ❌ Failed Tests Overview\n\n';
        md += `Found **${totalFailed}** failed test(s) requiring attention.\n\n`;

        // Generate subsection for each source
        for (const [sourceName, failedTests] of Object.entries(failedBySource)) {
            md += `### ${sourceName}\n\n`;
            md += `**${failedTests.length}** failed test(s)\n\n`;
            
            md += '| Test | Actions Required |\n';
            md += '|------|------------------|\n';

            for (const item of failedTests) {
                const test = item.test;
                const testNumber = test.testNumber || 'N/A';
                const testName = test.name || test.description || '';
                
                // Collect all actions required from all validation methods
                const allActions = [];
                if (test.validation && test.validation.methods) {
                    for (const method in test.validation.methods) {
                        const methodData = test.validation.methods[method];
                        if (methodData.result && methodData.result.actionsRequired) {
                            allActions.push(...methodData.result.actionsRequired);
                        }
                    }
                }
                
                const actionsText = allActions.length > 0 
                    ? allActions.join('; ')
                    : 'See test details';
                
                // Create clickable link using HTML anchor for PDF compatibility
                const testDisplay = testName ? `${testNumber} - ${testName}` : testNumber;
                const testLink = `<a href="#${item.anchor}">${testDisplay}</a>`;
                
                md += `| ${testLink} | ${actionsText} |\n`;
            }
            
            md += '\n';
        }

        md += '---\n\n';
        return md;
    }

    /**
     * Generate GitHub-style slug from heading text
     * Matches the slug generation in markdown_converter.js
     * @param {string} text - Heading text
     * @returns {string} - URL slug for anchor link
     */
    generateSlug(text) {
        return text
            .toLowerCase()
            .replace(/[^\w\s-]/g, '') // Remove special characters except word chars, spaces, hyphens
            .replace(/\s+/g, '-')      // Replace spaces with hyphens
            .replace(/-+/g, '-')       // Replace multiple hyphens with single hyphen
            .replace(/^-|-$/g, '');    // Remove leading/trailing hyphens
    }

    /**
     * Generate footer
     */
    generateFooter() {
        let md = '\n---\n\n';
        md += '*This report was automatically generated by the Microsoft Fabric Workload Validation System*\n';
        return md;
    }
}

module.exports = MarkdownReportGenerator;
