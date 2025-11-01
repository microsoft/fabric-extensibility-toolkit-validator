/**
 * Report Generation Module
 * Entry point for validation report generation
 * 
 * Consolidated Reports Only - Single MD + PDF per workload
 */

const ReportGenerator = require('./report_generator');
const MarkdownReportGenerator = require('./markdown_report_generator');
const PdfReportGenerator = require('./pdf_report_generator');

module.exports = {
    ReportGenerator,
    MarkdownReportGenerator,
    PdfReportGenerator
};
