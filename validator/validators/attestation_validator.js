/**
 * Attestation Validator Module
 * =============================
 * 
 * Validates attestation documents for Microsoft Fabric workload certification.
 * Downloads attestation documents and verifies required content is present.
 * 
 * Purpose:
 * --------
 * Ensures workload publishers provide attestation documents that:
 * - Are accessible at the specified URL
 * - Contain required certification terms
 * - Meet minimum content requirements
 * - Use supported document formats
 * 
 * Validation Type:
 * ---------------
 * **Fully Automated** - No user interaction required
 * - Downloads attestation document during initialization
 * - Extracts text content from various formats
 * - Validates required terms automatically
 * - Reports detailed download and validation results
 * 
 * Supported Document Formats:
 * --------------------------
 * - **PDF** (.pdf) - Text extraction via pdf-parse
 * - **Word Documents** (.docx) - Text extraction via mammoth
 * - **Plain Text** (.txt) - Direct text reading
 * - **HTML** (.html, .htm) - HTML to text conversion
 * - **Markdown** (.md) - Markdown parsing
 * 
 * Validation Flow:
 * ---------------
 * 1. **Initialization**:
 *    - Extract attestation URL from manifest
 *    - Download document using AttestationDownloader
 *    - Extract text content based on document type
 *    - Cache content for all test cases
 * 
 * 2. **Validation**:
 *    - Check if document was downloaded successfully
 *    - Re-download if content is missing (recovery)
 *    - Validate required terms are present (case-insensitive)
 *    - Return detailed result with download info
 * 
 * Attestation URL Location in Manifest:
 * -------------------------------------
 * ```
 * manifest.product.productDetail.supportLink.certification.url
 * ```
 * 
 * Example URL:
 * ```
 * "https://go.microsoft.com/fwlink/?linkid=12345"
 * "https://docs.microsoft.com/attestation/my-workload"
 * ```
 * 
 * Configuration Example:
 * ---------------------
 * ```json
 * {
 *   "containsStrings": [
 *     "certification",
 *     "compliance",
 *     "security",
 *     "data protection",
 *     "{{workloadName}}",
 *     "{{workloadId}}"
 *   ]
 * }
 * ```
 * 
 * Placeholder Support:
 * -------------------
 * Supports dynamic placeholders that are replaced with actual values:
 * - **{{workloadName}}**: Replaced with workload display name
 * - **{{workloadId}}**: Replaced with workload ID (e.g., "2bit.dbt")
 * - **{{itemName}}**: Replaced with item display name (for item tests)
 * - **{{itemId}}**: Replaced with item ID (for item tests)
 * 
 * Example with placeholders:
 * ```json
 * {
 *   "containsStrings": [
 *     "{{workloadName}} complies with Microsoft Fabric standards",
 *     "Workload ID: {{workloadId}}"
 *   ]
 * }
 * ```
 * 
 * Validation Modes:
 * ----------------
 * 1. **Accessibility Check** (no containsStrings):
 *    - Verifies document can be downloaded
 *    - Returns PASS if accessible
 *    - No content validation
 * 
 * 2. **Content Validation** (with containsStrings):
 *    - Downloads and extracts text
 *    - Checks for all required terms (case-insensitive)
 *    - Returns PASS only if all terms found
 *    - Returns FAIL with missing terms list
 * 
 * Download Features:
 * -----------------
 * - **Redirect following**: Handles go.microsoft.com links
 * - **Timeout handling**: 30 second timeout
 * - **Retry logic**: Automatic re-download on failure
 * - **Format detection**: Content-Type based format detection
 * - **Error recovery**: Detailed error messages
 * 
 * Result Information:
 * ------------------
 * Returns detailed information about:
 * - Document accessibility (HTTP status, content type)
 * - Download metadata (redirects, content length)
 * - Term validation (found/missing terms)
 * - Automatic check results (pass/fail with details)
 * 
 * Common Use Cases:
 * ----------------
 * - Certification attestation documents
 * - Compliance documentation
 * - Security attestations
 * - Data protection statements
 * - Terms of service agreements
 * 
 * Error Handling:
 * --------------
 * - Missing URL in manifest → FAIL with actionsRequired
 * - Download failure (404, timeout) → FAIL with retry attempt
 * - Invalid format (unparseable) → FAIL with format error
 * - Missing required terms → FAIL with missing terms list
 * 
 * @module validator/validators/attestation_validator
 * @extends BaseValidator
 */

const BaseValidator = require('./base_validator');
const AttestationDownloader = require('../downloaders/attestation_downloader');
const TestStatus = require('./test_status');
const logger = require('../utils/logger');

/**
 * AttestationValidator
 * ====================
 * 
 * Validates attestation documents automatically without user interaction.
 * Downloads documents once during initialization, reuses for all tests.
 * 
 * Key Features:
 * - Automatic document download during initialization
 * - Text extraction from PDF, DOCX, TXT, HTML, MD formats
 * - Case-insensitive term validation
 * - Automatic re-download on missing content (recovery)
 * - Detailed download and validation results
 * 
 * Lifecycle:
 * - initialize(): Downloads attestation document once
 * - performValidation(): Validates terms for each test case
 * - Caches content to avoid repeated downloads
 * 
 * @class AttestationValidator
 * @extends BaseValidator
 */
class AttestationValidator extends BaseValidator {
    /**
     * Create an attestation validator
     * @param {Object} config - Validator configuration
     */
    constructor(config = {}) {
        super('ATTESTATION', config);
        
        // Attestation document state (cached across test cases)
        this.attestationDocumentUrl = null; // URL from manifest
        this.attestationContent = null; // Raw document content (buffer/string)
        this.attestationTextContent = null; // Extracted text content
        this.attestationDownloadResult = null; // Full download result with metadata
    }

    /**
     * Initialize Attestation Validator
     * ================================
     * 
     * Downloads attestation document during initialization phase.
     * Content is cached and reused across all test cases to avoid repeated downloads.
     * 
     * Initialization Steps:
     * --------------------
     * 1. Extract attestation URL from manifest:
     *    `product.productDetail.supportLink.certification.url`
     * 
     * 2. Download document using AttestationDownloader:
     *    - Follows redirects (e.g., go.microsoft.com links)
     *    - 30 second timeout
     *    - Detects content type (PDF, DOCX, TXT, etc.)
     * 
     * 3. Extract text content based on document type:
     *    - PDF: Uses pdf-parse library
     *    - DOCX: Uses mammoth library
     *    - TXT/HTML/MD: Direct text extraction
     * 
     * 4. Cache content in instance properties:
     *    - this.attestationDocumentUrl: Original URL
     *    - this.attestationContent: Raw content (buffer/string)
     *    - this.attestationTextContent: Extracted text
     *    - this.attestationDownloadResult: Full result with metadata
     * 
     * Error Handling:
     * --------------
     * Failures are handled silently during initialization:
     * - Missing manifest → Skip download (will fail in validation)
     * - Missing URL → Skip download (will fail in validation)
     * - Download error → Catch and store null (will retry in validation)
     * 
     * This approach allows validation to continue and report detailed
     * errors during performValidation() rather than blocking initialization.
     * 
     * Download Metadata Captured:
     * --------------------------
     * - HTTP status code
     * - Content type (MIME type)
     * - Content length (bytes)
     * - Redirect chain (URL hops)
     * - Final URL (after redirects)
     * 
     * @param {ValidationContext} context - Validation context with manifest access
     * @returns {Promise<void>}
     */
    async initialize(context) {
        // Get manifest from ValidationContext
        const manifest = await context.getManifest();
        
        if (!manifest) {
            return; // Skip initialization if no manifest (will report error in validation)
        }

        // Get attestation URL from manifest: product.productDetail.supportLink.certification.url
        this.attestationDocumentUrl = manifest?.product?.productDetail?.supportLink?.certification?.url;
        
        if (!this.attestationDocumentUrl) {
            return; // Skip download if no URL (will report error in validation)
        }

        // Download attestation content using AttestationDownloader
        const downloader = new AttestationDownloader({
            timeout: 30000, // 30 second timeout for large documents
            maxRedirects: 10 // Support redirect chains (e.g., go.microsoft.com)
        });

        try {
            this.attestationDownloadResult = await downloader.downloadAndExtractText(this.attestationDocumentUrl);

            if (this.attestationDownloadResult.success) {
                this.attestationContent = this.attestationDownloadResult.content;
                this.attestationTextContent = this.attestationDownloadResult.textContent;
            }

        } catch (error) {
            // Silent fail - error will be reported in performValidation()
            // This allows other validators to continue and provides detailed error during validation
        }
    }

    /**
     * Perform Attestation Validation
     * ==============================
     * 
     * Validates attestation document accessibility and required content.
     * Fully automatic - no user interaction required.
     * 
     * Validation Logic:
     * ----------------
     * 1. **Check URL Present**:
     *    - Verify attestation URL exists in manifest
     *    - FAIL if missing with actionsRequired
     * 
     * 2. **Check Download Success**:
     *    - Verify document was downloaded during initialize()
     *    - If missing or empty, attempt re-download (recovery)
     *    - FAIL if re-download fails
     * 
     * 3. **Validate Required Terms** (if config.containsStrings provided):
     *    - Extract required terms from config
     *    - Search document text (case-insensitive)
     *    - PASS if all terms found
     *    - FAIL if any terms missing (list missing terms)
     * 
     * 4. **Accessibility Check** (if no containsStrings):
     *    - PASS if document downloadable
     *    - No content validation required
     * 
     * Configuration Parameters:
     * ------------------------
     * @param {string[]} config.containsStrings - Required terms to find in document (optional)
     *   - Example: ["certification", "compliance", "security"]
     *   - Supports placeholders: {{workloadName}}, {{workloadId}}, {{itemName}}, {{itemId}}
     *   - Case-insensitive matching
     *   - All terms must be present for PASS
     * 
     * Recovery Mechanism:
     * ------------------
     * If attestationTextContent is missing/empty:
     * 1. Log re-download attempt
     * 2. Use AttestationDownloader to fetch document again
     * 3. Extract text content
     * 4. Update cached properties
     * 5. Continue with validation
     * 
     * This handles cases where:
     * - initialize() failed silently
     * - Document format wasn't supported initially
     * - Content extraction failed during initialization
     * 
     * Return Values:
     * -------------
     * Success (all terms found):
     * ```
     * {
     *   status: 'PASS',
     *   finding: 'Attestation contains all required terms (3/3): certification, compliance, security',
     *   evidence: 'Automatic validation of attestation document from [URL]',
     *   attestationPresent: true,
     *   automaticCheck: { foundWords: [...], missingWords: [], allFound: true, ... },
     *   downloadInfo: { statusCode: 200, contentType: 'application/pdf', ... }
     * }
     * ```
     * 
     * Failure (missing terms):
     * ```
     * {
     *   status: 'FAIL',
     *   finding: 'Attestation missing required terms (2/3 found). Missing: security',
     *   actionsRequired: ['Update attestation document to include missing terms: security'],
     *   attestationPresent: true,
     *   automaticCheck: { foundWords: [...], missingWords: ['security'], allFound: false, ... }
     * }
     * ```
     * 
     * Failure (URL missing):
     * ```
     * {
     *   status: 'FAIL',
     *   finding: 'No attestation URL provided in manifest',
     *   evidence: 'Attestation URL not found at product.productDetail.supportLink.certification.url',
     *   actionsRequired: ['Add attestation URL to manifest at [path]'],
     *   attestationPresent: false
     * }
     * ```
     * 
     * @param {ValidatorContext} context - Validation context with test case and config
     * @param {Object} config - Method configuration from test case
     * @returns {Promise<Object>} - Validation result object
     */
    async performValidation(context, config) {
        // Use the attestation URL loaded during initialization
        const attestationUrl = this.attestationDocumentUrl;
        
        if (!attestationUrl) {
            return {
                status: TestStatus.FAIL,
                findings: ['No attestation URL provided in manifest'],
                evidence: 'Attestation URL not found at product.productDetail.supportLink.certification.url',
                actionsRequired: ['Add attestation URL to manifest at product.productDetail.supportLink.certification.url'],
                attestationPresent: false
            };
        }

        // Check if attestation was downloaded successfully OR if text content is empty (re-download needed)
        if (!this.attestationDownloadResult || !this.attestationDownloadResult.success || !this.attestationTextContent) {
            // Re-download attestation if content is missing (may have been downloaded before PDF support was added)
            if (!this.attestationTextContent && this.attestationDocumentUrl) {
                logger.info('   🔄 Re-downloading attestation document (content empty from previous attempt)...');
                const downloader = new AttestationDownloader({
                    timeout: 30000,
                    maxRedirects: 10
                });

                try {
                    this.attestationDownloadResult = await downloader.downloadAndExtractText(this.attestationDocumentUrl);

                    if (this.attestationDownloadResult.success) {
                        this.attestationContent = this.attestationDownloadResult.content;
                        this.attestationTextContent = this.attestationDownloadResult.textContent;
                        logger.info(`   ✅ Downloaded attestation successfully (${this.attestationTextContent?.length || 0} characters)`);
                    } else {
                        return {
                            status: TestStatus.FAIL,
                            findings: [`Attestation document could not be downloaded: ${this.attestationDownloadResult?.error || 'Unknown error'}`],
                            evidence: `Failed to access ${attestationUrl}`,
                            actionsRequired: ['Ensure attestation URL is valid and accessible'],
                            attestationPresent: false,
                            attestationUrl: attestationUrl
                        };
                    }

                } catch (error) {
                    return {
                        status: TestStatus.FAIL,
                        findings: [`Attestation document could not be downloaded: ${error.message}`],
                        evidence: `Failed to access ${attestationUrl}`,
                        actionsRequired: ['Ensure attestation URL is valid and accessible'],
                        attestationPresent: false,
                        attestationUrl: attestationUrl
                    };
                }
            } else {
                return {
                    status: TestStatus.FAIL,
                    findings: [`Attestation document could not be downloaded: ${this.attestationDownloadResult?.error || 'Unknown error'}`],
                    evidence: `Failed to access ${attestationUrl}`,
                    actionsRequired: ['Ensure attestation URL is valid and accessible'],
                    attestationPresent: false,
                    attestationUrl: attestationUrl
                };
            }
        }

        // Extract config from context
        const testCase = context.testCase;
        let containsStrings = config?.containsStrings || [];

        // Replace placeholders with actual values
        if (containsStrings.length > 0) {
            containsStrings = this.replacePlaceholders(containsStrings, context);
        }

        // Automated validation: Check if attestation contains required words
        if (containsStrings.length === 0) {
            // No words to check - just verify document is accessible
            return {
                status: TestStatus.PASS,
                findings: ['Attestation document is accessible'],
                evidence: `Document downloaded successfully from ${this.attestationDownloadResult.finalUrl}`,
                actionsRequired: [],
                attestationPresent: true,
                attestationUrl: this.attestationDownloadResult.finalUrl,
                originalUrl: attestationUrl,
                automaticCheck: null,
                downloadInfo: {
                    statusCode: this.attestationDownloadResult.statusCode,
                    contentType: this.attestationDownloadResult.contentType,
                    contentLength: this.attestationDownloadResult.contentLength,
                    redirects: this.attestationDownloadResult.redirectChain.length - 1
                }
            };
        }

        // Check for required words
        const automaticValidationResult = this.checkContainsStrings(containsStrings);
        
        // Determine status based on word check
        let status = TestStatus.PASS;
        let findings = [];
        let actionsRequired = [];
        
        if (automaticValidationResult.allFound) {
            status = TestStatus.PASS;
            findings = [`Attestation contains all required terms (${automaticValidationResult.totalFound}/${automaticValidationResult.totalRequired})`];
            // Add each found term as a separate finding
            automaticValidationResult.foundWords.forEach(word => {
                findings.push(`✓ Found required term: "${word}"`);
            });
            actionsRequired = [];
        } else {
            status = TestStatus.FAIL;
            findings = [`Attestation missing ${automaticValidationResult.missingWords.length} of ${automaticValidationResult.totalRequired} required terms`];
            // Add each missing term as a separate finding
            automaticValidationResult.missingWords.forEach(word => {
                findings.push(`✗ Missing required term: "${word}"`);
            });
            actionsRequired = ['Update attestation document to include missing terms'];
        }

        // Build result object
        const result = {
            attestationUrl: this.attestationDownloadResult.finalUrl,
            originalUrl: attestationUrl,
            automaticCheck: automaticValidationResult,
            status: status,
            attestationPresent: true,
            findings: findings,
            evidence: `Automatic validation of attestation document from ${this.attestationDownloadResult.finalUrl}`,
            actionsRequired: actionsRequired,
            downloadInfo: {
                statusCode: this.attestationDownloadResult.statusCode,
                contentType: this.attestationDownloadResult.contentType,
                contentLength: this.attestationDownloadResult.contentLength,
                redirects: this.attestationDownloadResult.redirectChain.length - 1
            }
        };

        return result;
    }

    /**
     * Check if Attestation Contains Required Strings
     * ==============================================
     * 
     * Performs case-insensitive search for required terms in document text.
     * Helper method used by performValidation() for term validation.
     * 
     * Algorithm:
     * ---------
     * 1. Convert document text to lowercase
     * 2. For each required word:
     *    - Convert word to lowercase
     *    - Check if present in document text (substring match)
     *    - Add to foundWords or missingWords list
     * 3. Calculate statistics (total found, total required)
     * 4. Determine if all words found (allFound boolean)
     * 
     * Search Strategy:
     * ---------------
     * - **Case-insensitive**: "Certification" matches "certification"
     * - **Substring match**: Word can appear anywhere in document
     * - **Simple contains**: Uses String.includes() for performance
     * - **No word boundaries**: "cert" would match "certification"
     * 
     * Edge Cases:
     * ----------
     * - Empty document text → All words reported as missing
     * - Empty words array → Returns allFound=true (no requirements)
     * - Null/undefined text → Treats as empty, all words missing
     * 
     * Example Usage:
     * -------------
     * ```javascript
     * const result = this.checkContainsStrings(['certification', 'compliance', 'security']);
     * // Returns:
     * {
     *   foundWords: ['certification', 'compliance'],
     *   missingWords: ['security'],
     *   allFound: false,
     *   totalRequired: 3,
     *   totalFound: 2
     * }
     * ```
     * 
     * @param {string[]} words - Array of words/terms to search for
     * @returns {Object} Validation result object
     * @returns {string[]} return.foundWords - Words found in document
     * @returns {string[]} return.missingWords - Words not found in document
     * @returns {boolean} return.allFound - True if all words found
     * @returns {number} return.totalRequired - Total words to search for
     * @returns {number} return.totalFound - Count of words actually found
     */
    checkContainsStrings(words) {
        // Handle missing or empty document text
        if (!this.attestationTextContent) {
            return {
                foundWords: [],
                missingWords: words,
                allFound: false,
                totalRequired: words.length,
                totalFound: 0
            };
        }

        // Convert document to lowercase once for efficiency
        const textLower = this.attestationTextContent.toLowerCase();
        const foundWords = [];
        const missingWords = [];

        // Check each required word
        for (const word of words) {
            const wordLower = word.toLowerCase();
            if (textLower.includes(wordLower)) {
                foundWords.push(word); // Keep original casing for reporting
            } else {
                missingWords.push(word);
            }
        }

        return {
            foundWords,
            missingWords,
            allFound: missingWords.length === 0,
            totalRequired: words.length,
            totalFound: foundWords.length
        };
    }

    /**
     * Create Documentation for Attestation Validation
     * ===============================================
     * 
     * Generates comprehensive documentation for attestation document validation based on the
     * specific configuration. Explains document requirements and validation approach.
     * 
     * @param {ValidatorContext} context - Validation context with test case and config
     * @param {Object} config - Attestation validation configuration
     * @returns {Promise<Object>} - Documentation object
     */
    async createDocumentation(context, config) {
        
        // Build description
        let description = 'Make sure the information in the Attestation document is valid, can be reached and follows the template. ';
               
        // Build requirements list
        const requirements = [
            'Attestation document URL must be present in manifest',
            'Document must be downloadable and accessible',
            'Document must be in a supported format (Website, PDF)',
            'Document must follow the template format',
            'Document content must be extractable and readable'
        ];
        
        
        return {
            method: 'ATTESTATION',
            description,
            requirements
        };
    }
}

module.exports = AttestationValidator;
