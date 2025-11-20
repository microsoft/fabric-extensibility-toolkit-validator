/**
 * @fileoverview Manifest Image Assets Validator - Validates all images in product.assetsV2.images array
 * 
 * VALIDATION METHOD: MANIFEST_IMAGE_ASSETS_VALIDATOR
 * 
 * PURPOSE:
 * The ManifestImageAssetsValidator performs comprehensive validation of ALL images in the manifest's
 * assetsV2.images array. It checks image types, detects template/default images, and validates data URL
 * formats. This is a bulk image validation - use IMAGE_VALIDATOR for dimension validation of specific images.
 * 
 * VALIDATION FLOW:
 * 1. Initialize Phase:
 *    - Loads template images from ValidationContext.getOriginalAssetsPaths()
 *    - Computes SHA-256 hashes for all template images (PNG, JPG, JPEG, SVG)
 *    - Stores hashes in Map for fast template detection
 *    - Continues validation even if template loading fails
 * 
 * 2. Validation Phase (performValidation):
 *    - Extracts assetsV2.images array from manifest
 *    - Validates each image in the array:
 *      a. Checks dataUrl exists and has valid base64 format
 *      b. Validates MIME type against approved types (image/png, image/jpeg, image/svg+xml)
 *      c. Computes SHA-256 hash of image data
 *      d. Checks hash against template image hashes (detects default images)
 *    - Aggregates results across all images
 * 
 * 3. Result Phase:
 *    - Returns PASS if all images valid (approved types, custom images, valid data URLs)
 *    - Returns FAIL with detailed evidence if any validation failures
 *    - Provides actionsRequired guidance for fixing specific issues
 * 
 * VALIDATION CHECKS:
 * 
 * Check 1: Approved Image Types
 * - Valid: image/png, image/jpeg, image/svg+xml
 * - Invalid: image/gif, image/bmp, image/webp, or any other type
 * - Result: FAIL if any images have unapproved types
 * 
 * Check 2: Custom Images (Not Template/Default)
 * - Computes SHA-256 hash of each image's base64 data
 * - Compares against template image hashes from originalAssets
 * - Result: FAIL if any images match template/default images
 * 
 * Check 3: Valid Data URLs
 * - Format: data:image/{type};base64,{base64data}
 * - Validates format using regex pattern
 * - Result: FAIL if dataUrl missing or invalid format
 * 
 * APPROVED IMAGE TYPES:
 * ✅ image/png - Portable Network Graphics (recommended for icons/logos)
 * ✅ image/jpeg - JPEG images (recommended for photos/screenshots)
 * ✅ image/svg+xml - Scalable Vector Graphics (recommended for scalable icons)
 * ❌ image/gif - Not approved
 * ❌ image/webp - Not approved
 * ❌ image/bmp - Not approved
 * 
 * TEMPLATE IMAGE DETECTION:
 * Template images are detected by comparing SHA-256 hashes:
 * 1. Template images loaded from ValidationContext.getOriginalAssetsPaths()
 * 2. Each template image hashed during initialization
 * 3. Each manifest image hashed during validation
 * 4. Hash comparison identifies matches to template/default images
 * 5. Publishers must replace template images with custom branding
 * 
 * CONFIGURATION:
 * This validator requires NO configuration - it automatically validates ALL images in manifest.
 * Configuration example (empty config is valid):
 * ```javascript
 * {
 *   // No configuration needed
 * }
 * ```
 * 
 * VALIDATION RESULT STRUCTURE:
 * 
 * Success Example:
 * ```javascript
 * {
 *   status: "PASS",
 *   finding: "All 8 images validated successfully",
 *   evidence: "All images have approved types and are custom (not template images). Valid types: 8, Custom images: 8",
 *   extractedValue: "8 images found in manifest",
 *   actionsRequired: []
 * }
 * ```
 * 
 * Failure Example (Invalid Types):
 * ```javascript
 * {
 *   status: "FAIL",
 *   finding: "Image validation failed: 2 image(s) have invalid types: (banner = image/gif), (logo = image/bmp)",
 *   evidence: "Total images analyzed: 8\nValid types: 6\nCustom images: 8\n\n❌ Invalid Image Types:\n  - \"banner\": image/gif (approved: image/png, image/jpeg, image/svg+xml)\n  - \"logo\": image/bmp (approved: image/png, image/jpeg, image/svg+xml)",
 *   extractedValue: "8 images found in manifest",
 *   actionsRequired: ["Update images to use approved types: image/png, image/jpeg, or image/svg+xml"]
 * }
 * ```
 * 
 * Failure Example (Template Images):
 * ```javascript
 * {
 *   status: "FAIL",
 *   finding: "Image validation failed: 2 image(s) are using template/default images: (icon = DefaultIcon.png), (banner = DefaultBanner.png)",
 *   evidence: "Total images analyzed: 8\nValid types: 8\nCustom images: 6\n\n❌ Template/Default Images Detected:\n  - \"icon\": Matches template file \"DefaultIcon.png\"\n  - \"banner\": Matches template file \"DefaultBanner.png\"",
 *   extractedValue: "8 images found in manifest",
 *   actionsRequired: ["Replace template/default images with custom branding images specific to your workload"]
 * }
 * ```
 * 
 * ERROR HANDLING:
 * - No assetsV2.images → PENDING status (not FAIL - may be intentional)
 * - Template loading fails → Warning logged, validation continues without template detection
 * - Invalid dataUrl format → FAIL with specific images listed
 * - Validation error → FAIL with error message and stack trace
 * 
 * USAGE EXAMPLES:
 * 
 * Example 1: Standard Validation (All Images Pass)
 * ```javascript
 * const validator = new ManifestImageAssetsValidator();
 * await validator.initialize(context);
 * const result = await validator.performValidation(context, {});
 * // Result: PASS - All images have approved types and are custom
 * ```
 * 
 * Example 2: Template Image Detected
 * ```javascript
 * // Manifest contains image matching template hash
 * const result = await validator.performValidation(context, {});
 * // Result: FAIL - Template image detected, must be replaced
 * ```
 * 
 * SPECIAL FEATURES:
 * - SHA-256 hash comparison for exact template image detection
 * - Bulk validation of all images in single operation
 * - Detailed evidence with per-image issues
 * - Graceful degradation if template loading fails
 * - Supports multiple approved image types
 * 
 * RELATIONSHIP TO OTHER VALIDATORS:
 * - ManifestImageAssetsValidator: Validates ALL images (types, templates, data URLs)
 * - ImageValidator: Validates SPECIFIC image dimensions and types
 * - ImagesValidator: Validates multiple SPECIFIC images (array handling)
 * 
 * Use ManifestImageAssetsValidator for comprehensive image asset validation.
 * Use ImageValidator/ImagesValidator for dimension requirements on specific images.
 * 
 * DEPENDENCIES:
 * - BaseValidator: Inherits core validation logic
 * - crypto: SHA-256 hash computation for template detection
 * - fs/path: Template image file loading
 * - ValidationContext: Original assets path resolution
 * - TestStatus: Status constants (PASS, FAIL, WARNING, PENDING, ERROR)
 * 
 * NOTES:
 * - Template image detection requires ValidationContext.getOriginalAssetsPaths() to return valid path
 * - Template loading is silent fail - validation continues even if templates unavailable
 * - All images must pass ALL checks (type, template, dataUrl) for PASS status
 * - Evidence provides detailed breakdown for debugging failures
 */

const BaseValidator = require('./base_validator');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const ValidationContext = require('../orchestrators/validation_context');
const TestStatus = require('./test_status');
const logger = require('../utils/logger');

/**
 * ManifestImageAssetsValidator - Validates all images in manifest assetsV2.images array
 * 
 * Extends BaseValidator to provide comprehensive bulk image validation including:
 * - Image type validation (approved MIME types only)
 * - Template image detection (SHA-256 hash comparison)
 * - Data URL format validation
 * - Comprehensive result aggregation
 * 
 * KEY FEATURES:
 * ✅ Bulk validation of ALL images in manifest
 * ✅ SHA-256 hash-based template image detection
 * ✅ Approved MIME type enforcement (PNG, JPEG, SVG)
 * ✅ Base64 data URL format validation
 * ✅ Detailed per-image issue reporting
 * ✅ Graceful degradation if template loading fails
 * ✅ Comprehensive evidence for debugging
 * 
 * LIFECYCLE:
 * 1. constructor() - Initialize with approved types and hash map
 * 2. initialize(context) - Load and hash template images
 * 3. performValidation(context, config) - Validate all images in manifest
 * 4. Result aggregation with detailed evidence
 */
class ManifestImageAssetsValidator extends BaseValidator {
    constructor(config = {}) {
        super('MANIFEST_IMAGE_ASSETS', config);
        
        // Approved image types (MIME types)
        this.approvedTypes = ["image/png", "image/jpeg", "image/svg+xml"];
        
        // Template image hashes (loaded in initialize)
        this.templateImageHashes = new Map(); // hash -> filename
        this.templateImagesLoaded = false;
    }


    /**
     * Initialize validator - load template images and compute hashes
     * 
     * INITIALIZATION STEPS:
     * 1. Check if already initialized (skip if templateImagesLoaded=true)
     * 2. Get original assets directory from ValidationContext.getOriginalAssetsPaths()
     * 3. Check if directory exists
     * 4. Read all files from directory
     * 5. Filter for image files (PNG, JPG, JPEG, SVG)
     * 6. For each image file:
     *    - Read file as Buffer
     *    - Compute SHA-256 hash
     *    - Store hash in templateImageHashes Map
     * 7. Log summary of loaded template images
     * 
     * ERROR HANDLING:
     * - Directory not found → Warning logged, continues without template detection
     * - File read error → Error logged, continues with remaining images
     * - Loading error → Error logged, validation continues (graceful degradation)
     * - All errors set templateImagesLoaded=true to prevent re-initialization
     * 
     * TEMPLATE IMAGE DETECTION:
     * Template images are the default/placeholder images provided in the original assets.
     * Publishers must replace these with custom branding images.
     * Hash comparison ensures exact match detection.
     * 
     * @param {Object} validationContext - Validation context
     * @returns {Promise<void>}
     */
    async initialize(validationContext) {
        if (this.templateImagesLoaded) {
            return; // Already loaded
        }

        logger.info(`[${this.validatorName}] Loading template images for comparison...`);

        try {
            const templateAssetsDir = ValidationContext.getOriginalAssetsPaths();

            // Check if directory exists
            if (!fs.existsSync(templateAssetsDir)) {
                logger.warn(`[${this.validatorName}] ⚠️  Template assets directory not found: ${templateAssetsDir}`);
                this.templateImagesLoaded = true;
                return;
            }

            // Read all files in the directory
            const files = fs.readdirSync(templateAssetsDir);
            const imageFiles = allFiles.filter(f => 
                f.toLowerCase().endsWith('.png') || 
                f.toLowerCase().endsWith('.jpg') || 
                f.toLowerCase().endsWith('.jpeg') || 
                f.toLowerCase().endsWith('.svg')
            );

            logger.info(`[${this.validatorName}] Found ${imageFiles.length} template images to hash`);

            // Load each image and compute hash
            for (const filename of imageFiles) {
                const filePath = path.join(templateAssetsDir, filename);
                const fileBuffer = fs.readFileSync(filePath);
                const hash = crypto.createHash('sha256').update(fileBuffer).digest('hex');
                
                this.templateImageHashes.set(hash, filename);
            }

            logger.info(`[${this.validatorName}] ✅ Loaded ${this.templateImageHashes.size} template image hashes`);
            this.templateImagesLoaded = true;

        } catch (error) {
            logger.error(`[${this.validatorName}] ❌ Error loading template images: ${error.message}`);
            // Don't fail validation if template loading fails, just log the error
            this.templateImagesLoaded = true;
        }
    }

    /**
     * Perform validation for a test case - Validates ALL images in manifest
     * 
     * VALIDATION LOGIC:
     * 1. Retrieve manifest from context
     * 2. Extract assetsV2.images array (returns PENDING if not found)
     * 3. For each image in array:
     *    a. Validate dataUrl exists and has valid format
     *    b. Parse dataUrl to extract MIME type and base64 data
     *    c. Validate MIME type against approved types
     *    d. Compute SHA-256 hash of image data
     *    e. Check hash against template image hashes
     * 4. Aggregate results (counts, issues, evidence)
     * 5. Build final result with status and detailed evidence
     * 
     * VALIDATION SEQUENCE (per image):
     * ```
     * Image → Check dataUrl exists
     *      ↓
     *      Parse dataUrl (extract type and base64 data)
     *      ↓
     *      Validate MIME type (approved types)
     *      ↓
     *      Compute SHA-256 hash
     *      ↓
     *      Check template hash match
     *      ↓
     *      Aggregate result
     * ```
     * 
     * RESULT AGGREGATION:
     * Results tracked across all images:
     * - totalImages: Total count of images in array
     * - validTypes: Count of images with approved MIME types
     * - customImages: Count of images NOT matching template hashes
     * - invalidTypes: Array of images with unapproved MIME types
     * - templateImages: Array of images matching template hashes
     * - invalidDataUrls: Array of images with missing/invalid dataUrls
     * 
     * RETURN VALUES:
     * 
     * Success (All Images Valid):
     * ```javascript
     * {
     *   status: "PASS",
     *   finding: "All 8 images validated successfully",
     *   evidence: "All images have approved types and are custom. Valid types: 8, Custom images: 8",
     *   extractedValue: "8 images found in manifest",
     *   actionsRequired: []
     * }
     * ```
     * 
     * Failure (Invalid Types):
     * ```javascript
     * {
     *   status: "FAIL",
     *   finding: "Image validation failed: 2 image(s) have invalid types: (banner = image/gif), (logo = image/bmp)",
     *   evidence: "Total images analyzed: 8\nValid types: 6\nCustom images: 8\n\n❌ Invalid Image Types:\n  - \"banner\": image/gif (approved: image/png, image/jpeg, image/svg+xml)",
     *   extractedValue: "8 images found in manifest",
     *   actionsRequired: ["Update images to use approved types: image/png, image/jpeg, or image/svg+xml"]
     * }
     * ```
     * 
     * Pending (No Images):
     * ```javascript
     * {
     *   status: "PENDING",
     *   finding: "No images found in manifest.assetsV2.images",
     *   evidence: "manifest.assetsV2.images is missing or not an array",
     *   extractedValue: null,
     *   actionsRequired: ["Ensure manifest contains assetsV2.images array with image assets"]
     * }
     * ```
     * 
     * ERROR HANDLING:
     * - No assetsV2.images → PENDING status (not failure)
     * - Validation exception → FAIL with error message and stack trace
     * - Individual image errors captured in invalidDataUrls array
     * 
     * @param {Object} context - Validation context containing manifest
     * @param {Object} config - Method configuration (not used for this validator)
     * @returns {Promise<Object>} Validation result with status, findings, evidence, extractedValue, actionsRequired
     */
    async performValidation(context, config) {
        const manifest = await context.getManifest();
        
        const result = {
            status: TestStatus.PENDING,
            findings: [],
            evidence: '',
            actionsRequired: [],
            extractedValue: null
        };

        try {
            // Check if assetsV2.images exists
            const images = this._extractImages(manifest);
            if (!images) {
                result.status = TestStatus.PENDING;
                result.findings = ['No images found in manifest.assetsV2.images'];
                result.evidence = 'manifest.assetsV2.images is missing or not an array';
                result.actionsRequired = ['Ensure manifest contains assetsV2.images array with image assets'];
                return result;
            }

            result.extractedValue = `${images.length} images found in manifest`;
            logger.info(`[${this.validatorName}] Validating ${images.length} images in assetsV2.images...`);

            // Validate all images
            const validationResults = this._validateAllImages(images);

            // Build and return result
            return this._buildValidationResult(result, validationResults);

        } catch (error) {
            result.status = TestStatus.FAIL;
            result.findings = [`Image assets validation error: ${error.message}`];
            result.evidence = error.stack;
            result.actionsRequired = ['Review image assets validation configuration'];
            return result;
        }
    }

    /**
     * Extract images array from manifest
     * @param {Object} manifest - The workload manifest
     * @returns {Array|null} Images array or null if not found
     * @private
     */
    _extractImages(manifest) {
        if (!manifest?.assetsV2?.images || !Array.isArray(manifest.assetsV2.images)) {
            return null;
        }
        return manifest.assetsV2.images;
    }

    /**
     * Validate all images in the array
     * @param {Array} images - Array of image objects
     * @returns {Array} Array of per-image validation results
     * @private
     */
    _validateAllImages(images) {
        const perImageResults = [];

        for (let i = 0; i < images.length; i++) {
            const image = images[i];
            const imageName = image.name || `Image ${i}`;
            
            // Create per-image result with all validation details
            const imageResult = {
                name: imageName,
                passed: true,
                issues: [],
                hasValidType: false,
                isCustom: false,
                hasValidDataUrl: false,
                imageType: null,
                matchesTemplate: null
            };
            
            this._validateSingleImage(image, imageName, imageResult);
            
            perImageResults.push(imageResult);
        }

        return perImageResults;
    }

    /**
     * Validate a single image
     * @param {Object} image - Image object from manifest
     * @param {string} imageName - Name of the image
     * @param {Object} imageResult - Per-image result tracker with all validation details
     * @private
     */
    _validateSingleImage(image, imageName, imageResult) {
        // Check if image has dataUrl
        if (!image.dataUrl) {
            imageResult.passed = false;
            imageResult.hasValidDataUrl = false;
            imageResult.issues.push('Missing dataUrl');
            return;
        }

        // Parse dataUrl
        const parsedData = this._parseDataUrl(image.dataUrl, imageName);
        if (!parsedData) {
            imageResult.passed = false;
            imageResult.hasValidDataUrl = false;
            imageResult.issues.push('Invalid dataUrl format');
            return;
        }

        imageResult.hasValidDataUrl = true;
        const { imageType, base64Data } = parsedData;
        imageResult.imageType = imageType;

        // Validate image type
        const typeValid = this.approvedTypes.includes(imageType);
        imageResult.hasValidType = typeValid;
        
        if (!typeValid) {
            imageResult.passed = false;
            imageResult.issues.push(`Invalid type: ${imageType} (approved: ${this.approvedTypes.join(', ')})`);
        }

        // Check for template images
        if (this.templateImagesLoaded && this.templateImageHashes.size > 0) {
            const imageBuffer = Buffer.from(base64Data, 'base64');
            const imageHash = crypto.createHash('sha256').update(imageBuffer).digest('hex');
            
            if (this.templateImageHashes.has(imageHash)) {
                const templateFilename = this.templateImageHashes.get(imageHash);
                imageResult.passed = false;
                imageResult.isCustom = false;
                imageResult.matchesTemplate = templateFilename;
                imageResult.issues.push(`Template image detected: ${templateFilename}`);
            } else {
                imageResult.isCustom = true;
            }
        } else {
            imageResult.isCustom = true; // Assume custom if no template checking available
        }
    }

    /**
     * Parse data URL to extract image type and base64 data
     * @param {string} dataUrl - Data URL string
     * @param {string} imageName - Name of the image (for logging)
     * @returns {Object|null} {imageType, base64Data} or null if invalid
     * @private
     */
    _parseDataUrl(dataUrl, imageName) {
        const dataUrlMatch = dataUrl.match(/^data:(image\/[\w+]+);base64,(.+)$/);
        if (!dataUrlMatch) {
            return null;
        }

        return {
            imageType: dataUrlMatch[1],
            base64Data: dataUrlMatch[2]
        };
    }

    /**
     * Build final validation result from per-image results
     * @param {Object} result - Result object to populate
     * @param {Array} perImageResults - Array of per-image validation results
     * @returns {Object} Populated result object
     * @private
     */
    _buildValidationResult(result, perImageResults) {
        const failedImages = perImageResults.filter(img => !img.passed);
        const hasFailures = failedImages.length > 0;

        // Build combined summary finding
        const findings = [];
        const totalImages = perImageResults.length;
        
        if (hasFailures) {
            // Add summary line
            const passedCount = totalImages - failedImages.length;
            findings.push(`Image validation: ${passedCount} passed, ${failedImages.length} failed out of ${totalImages} total images`);
            
            // Add each issue as a separate finding
            perImageResults.forEach(imageResult => {
                if (imageResult.issues.length > 0) {
                    // Each issue gets its own finding entry
                    imageResult.issues.forEach(issue => {
                        findings.push(`"${imageResult.name}": ${issue}`);
                    });
                }
            });
        } else {
            findings.push(`All ${totalImages} images validated successfully`);
        }

        // Set status and other fields
        if (hasFailures) {
            result.status = TestStatus.FAIL;
            result.findings = findings;
            result.evidence = this._buildEvidence(perImageResults);
            result.actionsRequired = this._buildActionsRequired(perImageResults);
        } else {
            // Calculate counts for PASS evidence
            const validTypeCount = perImageResults.filter(img => img.hasValidType).length;
            const customCount = perImageResults.filter(img => img.isCustom).length;
            
            result.status = TestStatus.PASS;
            result.findings = findings;
            result.evidence = `All images have approved types and are custom (not template images). Valid types: ${validTypeCount}, Custom images: ${customCount}`;
            result.actionsRequired = [];
        }

        return result;
    }

    /**
     * Build detailed evidence string
     * @param {Array} perImageResults - Array of per-image validation results
     * @returns {string} Formatted evidence string
     * @private
     */
    _buildEvidence(perImageResults) {
        const evidenceLines = [];
        const totalImages = perImageResults.length;
        const validTypeCount = perImageResults.filter(img => img.hasValidType).length;
        const customCount = perImageResults.filter(img => img.isCustom).length;
        
        evidenceLines.push(`Total images analyzed: ${totalImages}`);
        evidenceLines.push(`Valid types: ${validTypeCount}`);
        evidenceLines.push(`Custom images: ${customCount}`);

        // Group failures by type
        const invalidTypeImages = perImageResults.filter(img => !img.hasValidType);
        const templateImages = perImageResults.filter(img => img.matchesTemplate);
        const invalidDataUrlImages = perImageResults.filter(img => !img.hasValidDataUrl);

        if (invalidTypeImages.length > 0) {
            evidenceLines.push('\n❌ Invalid Image Types:');
            invalidTypeImages.forEach(img => {
                evidenceLines.push(`  - "${img.name}": ${img.imageType} (approved: ${this.approvedTypes.join(', ')})`);
            });
        }

        if (templateImages.length > 0) {
            evidenceLines.push('\n❌ Template/Default Images Detected:');
            templateImages.forEach(img => {
                evidenceLines.push(`  - "${img.name}": Matches template file "${img.matchesTemplate}"`);
            });
        }

        if (invalidDataUrlImages.length > 0) {
            evidenceLines.push('\n❌ Invalid DataUrls:');
            invalidDataUrlImages.forEach(img => {
                const issue = img.issues.find(i => i.includes('dataUrl'));
                evidenceLines.push(`  - "${img.name}": ${issue || 'Invalid or missing dataUrl'}`);
            });
        }

        return evidenceLines.join('\n');
    }

    /**
     * Build actions required array based on validation failures
     * @param {Array} perImageResults - Array of per-image validation results
     * @returns {Array} Array of action items needed to fix validation failures
     * @private
     */
    _buildActionsRequired(perImageResults) {
        const actions = [];

        const hasInvalidTypes = perImageResults.some(img => !img.hasValidType);
        const hasTemplateImages = perImageResults.some(img => img.matchesTemplate);
        const hasInvalidDataUrls = perImageResults.some(img => !img.hasValidDataUrl);

        if (hasInvalidTypes) {
            actions.push('Update images to use approved types: image/png, image/jpeg, or image/svg+xml');
        }
        if (hasTemplateImages) {
            actions.push('Replace template/default images with custom branding images specific to your workload');
        }
        if (hasInvalidDataUrls) {
            actions.push('Fix images with missing or invalid dataUrls in base64 format');
        }

        return actions;
    }
}

module.exports = ManifestImageAssetsValidator;
