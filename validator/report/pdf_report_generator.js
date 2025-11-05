/**
 * PDF Report Generator
 * Generates professional PDF reports directly from validation data
 * Uses Puppeteer (headless Chrome) for reliable PDF generation
 * Maintains same naming convention as markdown report: {WorkloadName}-{Stage}-Validation_Report.pdf
 */

const fs = require('fs').promises;
const path = require('path');
const ValidationContext = require('../orchestrators/validation_context');
const puppeteer = require('puppeteer');
const MarkdownConverter = require('../utils/markdown_converter');

class PdfReportGenerator {

    constructor() {
        this.logger = require('../utils/logger');
    }

    /**
     * Generate consolidated PDF report from markdown file (legacy method)
     * @param {string} markdownPath - Path to consolidated markdown report
     * @returns {Promise<string>} - Path to generated PDF
     */
    async generatePdf(markdownPath) {
        try {
            this.logger.debug(`📑 Generating consolidated PDF report...`);
            this.logger.debug(`   Source: ${path.basename(markdownPath)}`);
            
            // Check file size and warn if too large
            const stats = await fs.stat(markdownPath);
            const fileSizeMB = stats.size / (1024 * 1024);
            if (fileSizeMB > 10) {
                this.logger.debug(`   ⚠️ Large report detected (${fileSizeMB.toFixed(1)} MB) - PDF generation may take longer`);
            }
            
            // Step 1: Convert Markdown to HTML
            const htmlPath = await this.convertMarkdownToHtml(markdownPath);
            this.logger.debug(`   ✅ HTML generated`);
            
            // Step 2: Convert HTML to PDF
            const pdfPath = await this.convertHtmlToPdf(htmlPath);
            this.logger.debug(`   ✅ PDF generated: ${path.basename(pdfPath)}`);
            
            return pdfPath;
            
        } catch (error) {
            console.error(`   ❌ PDF generation failed: ${error.message}`);
            throw error;
        }
    }


    /**
     * Convert Markdown to HTML with professional styling (legacy method)
     * @param {string} markdownPath - Path to markdown file
     * @returns {Promise<string>} - Path to HTML file
     */
    async convertMarkdownToHtml(markdownPath) {
        try {
            const markdown = await fs.readFile(markdownPath, 'utf8');
            
            // Create HTML with professional styling optimized for PDF
            const html = `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Validation Report</title>
    <style>
        @page {
            size: A4;
            margin: 20mm 15mm;
        }
        
        body {
            font-family: 'Segoe UI', 'Calibri', Arial, sans-serif;
            line-height: 1.6;
            color: #333;
            font-size: 10pt;
            margin: 0;
            padding: 0;
        }
        
        h1 {
            color: #0078d4;
            border-bottom: 3px solid #0078d4;
            padding-bottom: 10px;
            margin-top: 0;
            font-size: 24pt;
            page-break-after: avoid;
        }
        
        h2 {
            color: #106ebe;
            margin-top: 25px;
            border-bottom: 2px solid #e1e1e1;
            padding-bottom: 8px;
            font-size: 18pt;
            page-break-before: always;  /* Insert page break before each major section */
            page-break-after: avoid;
        }
        
        h3 {
            color: #323130;
            margin-top: 20px;
            font-size: 14pt;
            page-break-after: avoid;
        }
        
        h4 {
            color: #605e5c;
            margin-top: 15px;
            margin-bottom: 8px;
            font-size: 11pt;
            page-break-after: avoid;
        }
        
        h5 {
            color: #0078d4;
            margin-top: 12px;
            margin-bottom: 6px;
            font-size: 10pt;
            font-weight: 600;
            background-color: #f3f9ff;
            padding: 6px 10px;
            border-left: 3px solid #0078d4;
            page-break-after: avoid;
        }
        
        p {
            margin: 8px 0;
            orphans: 3;
            widows: 3;
        }
        
        table {
            border-collapse: collapse;
            width: 100%;
            margin: 15px 0;
            page-break-inside: avoid;
        }
        
        th, td {
            border: 1px solid #d2d2d2;
            padding: 10px;
            text-align: left;
            font-size: 9pt;
        }
        
        th {
            background-color: #f3f2f1;
            font-weight: 600;
            color: #323130;
        }
        
        tr {
            page-break-inside: avoid;
        }
        
        hr {
            border: none;
            border-top: 1px solid #e1e1e1;
            margin: 15px 0;
        }
        
        strong {
            color: #323130;
            font-weight: 600;
        }
        
        ul, ol {
            margin: 8px 0 12px 0;
            padding-left: 25px;
            list-style-type: disc;
        }
        
        li {
            margin: 4px 0;
            line-height: 1.5;
            padding-left: 5px;
        }
        
        li strong {
            color: #323130;
        }
        
        /* Status indicators */
        .status-pass { color: #107c10; }
        .status-fail { color: #d13438; }
        .status-warning { color: #f7630c; }
        .status-pending { color: #8a8886; }
        
        /* Prevent orphaned headings (except h2 which has page-break-before) */
        h1, h3, h4, h5, h6 {
            page-break-after: avoid;
        }
        
        /* Keep test entries together on single page */
        .test-entry {
            page-break-inside: avoid;
            page-break-before: auto;
            page-break-after: auto;
            margin-top: 25px;
            margin-bottom: 25px;
            padding: 15px 0;
            border-top: 1px solid #f3f2f1;
        }
        
        /* Keep validation method sections together */
        .method-section {
            page-break-inside: avoid;
            margin-bottom: 12px;
            padding: 8px 0;
        }
        
        /* Prevent test headings from being orphaned */
        h4 {
            page-break-after: avoid;
            margin-top: 15px;
        }
        
        /* Code styling for manifest field paths */
        code {
            background: #f3f2f1;
            padding: 2px 6px;
            border-radius: 3px;
            font-family: Consolas, 'Courier New', monospace;
            font-size: 9pt;
        }
        
        /* Footer styling */
        .footer {
            margin-top: 30px;
            padding-top: 15px;
            border-top: 2px solid #e1e1e1;
            font-size: 8pt;
            color: #8a8886;
            text-align: center;
        }
    </style>
</head>
<body>
${this.markdownToHtml(markdown)}
</body>
</html>`;

            // Determine HTML path based on markdown filename
            // Input: {workload}-{stage}-Validation_Report.md
            // Output: {workload}-{stage}-Validation_Report.html
            const htmlPath = markdownPath.replace('.md', '.html');
            await fs.writeFile(htmlPath, html, 'utf8');
            
            return htmlPath;
            
        } catch (error) {
            throw new Error(`Failed to convert markdown to HTML: ${error.message}`);
        }
    }

    /**
     * Convert HTML to PDF using Puppeteer
     * @param {string} htmlPath - Path to HTML file
     * @returns {Promise<string>} - Path to PDF file
     */
    async convertHtmlToPdf(htmlPath) {
        let browser;
        try {
            
            this.logger.debug('   🎭 Launching headless browser...');
            
            // Enhanced browser launch options for better performance and reliability
            browser = await puppeteer.launch({
                headless: 'new',
                args: [
                    '--no-sandbox', 
                    '--disable-setuid-sandbox',
                    '--disable-dev-shm-usage', // Overcome limited resource problems
                    '--disable-extensions',
                    '--disable-gpu',
                    '--disable-web-security',
                    '--disable-features=VizDisplayCompositor',
                    '--memory-pressure-off' // Prevent memory-related slowdowns
                ]
            });
            
            const page = await browser.newPage();
            
            // Optimize page performance for PDF generation
            await page.setViewport({ width: 1200, height: 800 });
            
            // Disable images and unnecessary resources to speed up loading
            await page.setRequestInterception(true);
            page.on('request', (req) => {
                // Block unnecessary resources that slow down PDF generation
                if (req.resourceType() === 'image' || 
                    req.resourceType() === 'stylesheet' ||
                    req.resourceType() === 'font') {
                    req.abort();
                } else {
                    req.continue();
                }
            });
            
            // Increased timeouts for large reports (5 minutes total)
            const EXTENDED_TIMEOUT = 300000; // 5 minutes
            page.setDefaultTimeout(EXTENDED_TIMEOUT);
            page.setDefaultNavigationTimeout(EXTENDED_TIMEOUT);
            
            // Load HTML file with optimized wait strategy
            this.logger.debug('   📄 Loading HTML content for PDF conversion...');
            const htmlContent = await fs.readFile(htmlPath, 'utf8');
            
            // Use domcontentloaded instead of networkidle0 for faster processing
            // since we're blocking most external resources anyway
            await page.setContent(htmlContent, {
                waitUntil: 'domcontentloaded', // Much faster than networkidle0
                timeout: EXTENDED_TIMEOUT
            });
            
            // Generate PDF path - replace .html with .pdf
            // Input: {workload}-{stage}-Validation_Report.html
            // Output: {workload}-{stage}-Validation_Report.pdf
            const pdfPath = htmlPath.replace('.html', '.pdf');
            
            this.logger.debug('   📊 Generating PDF with optimized settings...');
            
            // Generate PDF with professional settings and optimizations
            await page.pdf({
                path: pdfPath,
                format: 'A4',
                margin: {
                    top: '20mm',
                    right: '15mm',
                    bottom: '20mm',
                    left: '15mm'
                },
                printBackground: true,
                preferCSSPageSize: true,
                timeout: EXTENDED_TIMEOUT // Apply extended timeout to PDF generation
            });
            
            this.logger.debug(`   ✅ PDF generated successfully: ${pdfPath}`);
            
            return pdfPath;
            
        } catch (error) {
            // Enhanced error handling with specific timeout and performance guidance
            if (error.message.includes('timeout') || error.message.includes('Navigation timeout')) {
                console.error(`   ❌ PDF generation timeout after 5 minutes`);
                console.error(`   💡 Performance Tips:`);
                console.error(`      • Report size may be too large (try reducing content)`);
                console.error(`      • Check system memory and CPU usage`);
                console.error(`      • Consider splitting large reports into sections`);
                console.error(`      • Verify no other intensive processes are running`);
            } else if (error.message.includes('Protocol error')) {
                console.error(`   ❌ Browser protocol error during PDF generation`);
                console.error(`   💡 Recovery Tips:`);
                console.error(`      • Restart the validation process`);
                console.error(`      • Check available system memory`);
                console.error(`      • Close other applications using Chrome/Edge`);
            } else {
                console.error(`   ❌ PDF generation failed: ${error.message}`);
                console.error(`   💡 General Tips:`);
                console.error(`      • Ensure Puppeteer is installed: npm install puppeteer`);
                console.error(`      • Check file permissions in output directory`);
                console.error(`      • Verify HTML content is valid`);
            }
            throw new Error(`Failed to generate PDF using Puppeteer: ${error.message}`);
        } finally {
            // Ensure browser is properly closed to free resources
            if (browser) {
                try {
                    this.logger.debug('   🔚 Closing browser...');
                    await browser.close();
                } catch (closeError) {
                    this.logger.debug(`Warning: Failed to close browser: ${closeError.message}`);
                }
            }
        }
    }

    /**
     * Simple markdown to HTML converter (delegates to centralized converter with PDF-specific enhancements)
     * @param {string} markdown - Markdown content
     * @returns {string} - HTML content
     */
    markdownToHtml(markdown) {
        // Use centralized converter for consistent list, table, and alert handling
        // Note: PDF mode includes GitHub-style alerts ([!TIP], [!WARNING], [!CAUTION])
        let html = MarkdownConverter.toHtml(markdown, { mode: 'pdf', includeAlerts: true });
        
        // PDF-SPECIFIC POST-PROCESSING
        
        // Convert code-wrapped fields (e.g., **Field:** `product.name`)
        // This runs after bold conversion, so we match the HTML output
        // Use <span> instead of <div> to avoid nesting block elements inside <p> or <li>
        html = html.replace(/<strong>Field:<\/strong>\s+<code[^>]*>(.+?)<\/code>/g, 
            '<span style="display: inline-block; margin: 8px 0;"><strong>Field:</strong> <code style="background: #f3f2f1; padding: 2px 6px; border-radius: 3px; font-family: Consolas, monospace;">$1</code></span>');
        
        // Convert validation result fields to structured format
        // Use <span> to keep inline formatting valid within paragraph contexts
        html = html.replace(/<strong>(Overall Status|Status|Value|Finding|Action Required|Validation Method|Validation Methods|Timestamp|Description):<\/strong>/g, 
            '<strong>$1:</strong>');
        
        // Wrap method sections (h5 + content) in divs for better page breaks
        html = html.replace(/(<h5>.*?<\/h5>)([\s\S]*?)(?=<h5>|<hr>|<h[234]>|$)/g, 
            '<div class="method-section">$1$2</div>');
        
        // Wrap test entries (h4 + all content until next h2/h3/h4) in div to keep on single page
        // This ensures each test case stays together: heading + status + all validation methods + findings
        html = html.replace(/(<h4>.*?<\/h4>[\s\S]*?)(?=<h[234]>|<hr>|$)/g, '<div class="test-entry">$1</div>');
        
        return html;
    }
}

module.exports = PdfReportGenerator;

module.exports = PdfReportGenerator;
