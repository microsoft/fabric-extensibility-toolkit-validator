/**
 * Report Generator
 * Main orchestrator for generating validation reports
 * Generates consolidated reports only (single MD + PDF per workload)
 */

const fs = require('fs').promises;
const path = require('path');
const MarkdownReportGenerator = require('./markdown_report_generator');
const PdfReportGenerator = require('./pdf_report_generator');
const ValidationContext = require('../orchestrators/validation_context');
const logger = require('../utils/logger');

class ReportGenerator {
    constructor(config = null) {
        this.markdownReportGen = new MarkdownReportGenerator();
        this.pdfReportGen = new PdfReportGenerator();
        this.config = config || require('../config'); // Use provided config or default public config
    }


    async generateReport(context) {
        try {
            if (!context) {
                throw new Error('context option is required');
            }

            logger.debug('📊 Generating complete report from: ' + context.toString());
            
            const generatedFiles = { markdown: null, pdf: null, html: null };
            
            logger.debug('📄 Step 1: Markdown Report');
            generatedFiles.markdown = await this.generateMarkdown(context);
            
            // Check if we need to generate HTML/PDF
            const needsPdf = this.config.reports.generatePdf;
            const needsHtml = this.config.reports.generateHtml;
            
            if (needsPdf || needsHtml) {
                logger.debug('📑 Step 2: HTML/PDF Reports');
                const pdfResult = await this.generatePdf(context, generatedFiles.markdown);
                
                if (needsPdf) {
                    generatedFiles.pdf = pdfResult.pdf;
                    logger.debug('   ✅ PDF generated: ' + path.basename(pdfResult.pdf));
                } else {
                    logger.debug('   ⏭️ PDF generation skipped (disabled in config)');
                }
                
                if (needsHtml) {
                    generatedFiles.html = pdfResult.html;
                    logger.debug('   ✅ HTML generated: ' + path.basename(pdfResult.html));
                } else {
                    logger.debug('   ⏭️ HTML not returned (disabled in config, but generated for PDF)');
                }
            } else {
                logger.debug('   ⏭️ HTML/PDF generation skipped (both disabled in config)');
            }
            
            logger.debug('✅ Complete report generation finished:');
            logger.debug('   📄 Markdown: ' + path.basename(generatedFiles.markdown));
            if (generatedFiles.pdf) {
                logger.debug('   📑 PDF: ' + path.basename(generatedFiles.pdf));
            }
            if (generatedFiles.html) {
                logger.debug('   📋 HTML: ' + path.basename(generatedFiles.html));
            }
            
            return generatedFiles;
            
        } catch (error) {
            logger.error('❌ Report generation failed: ' + error.message);
            throw error;
        }
    }


    async generateMarkdown(context) {
        try {
            
            if (!context) {
                throw new Error('context option is required');
            }

            logger.debug('📄 Generating Markdown report from: ' + context.toString());
            
            // Use ValidationContext to find validation files
            const workloadTests = await context.getWorkloadTests();
            const itemTests = await context.getAllItemTests();

            if (!workloadTests) {
                throw new Error('No workload validation file found in directory');
            }

            const itemCount = itemTests ? Object.keys(itemTests).length : 0;
            logger.debug('   Found: workload + ' + itemCount + ' item(s)');
            
            logger.debug('📝 Generating Markdown report...');
            const markdownPath = await this.markdownReportGen.generateConsolidatedReport(context);
            return markdownPath;
            
        } catch (error) {
            console.error('❌ Markdown generation failed: ' + error.message);
            throw error;
        }
    }

    async generatePdf(context, markdownPath) {
        try {
            if (!context) {
                throw new Error('context option is required');
            }

            logger.debug('📑 Generating PDF report from: ' + context.toString());
            
            // Use markdownPath if provided, otherwise find it
            let mdPath = markdownPath;
            if (!mdPath) {
                mdPath = await context.getReportPathMarkdown();
                logger.debug('   Looking for Markdown report: ' + path.basename(mdPath));
                try {
                    await fs.access(mdPath);
                } catch (error) {
                    throw new Error('No Markdown report found. Generate Markdown first using generateMarkdown()');
                }
            }
            
            logger.debug('   Source: ' + path.basename(mdPath));
            
            logger.debug('🔄 Converting markdown to PDF...');
            const pdfPath = await this.pdfReportGen.generatePdf(mdPath);
            
            const htmlPath = pdfPath.replace('.pdf', '_optimized.html');
            
            logger.debug('      ✅ PDF: ' + path.basename(pdfPath));
            logger.debug('      ✅ HTML: ' + path.basename(htmlPath));
            
            return { pdf: pdfPath, html: htmlPath };
            
        } catch (error) {
            console.error('❌ PDF generation failed: ' + error.message);
            throw error;
        }
    }

}

module.exports = ReportGenerator;
