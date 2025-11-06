/**
 * Images Validator Module (Plural - Multiple Images)
 * ===================================================
 * 
 * Validates multiple images from manifest arrays against dimension and type requirements.
 * Extends ImageValidator to handle array paths with [] notation.
 * 
 * Purpose:
 * --------
 * Validates collections of images in manifest arrays:
 * - Create experience card icons
 * - Custom action icons
 * - Artifact icons
 * - Tab icons
 * - Navigation item icons
 * 
 * Key Differences from ImageValidator:
 * -----------------------------------
 * - **ImageValidator**: Validates single image (e.g., "product.icon.name")
 * - **ImagesValidator**: Validates array of images (e.g., "artifacts[].icon.name")
 * 
 * Array Path Handling:
 * -------------------
 * Uses `[]` notation to indicate array traversal:
 * - `product.createExperience.cards[].icon.name` → Validates all card icons
 * - `artifacts[].icon.name` → Validates all artifact icons
 * - `tabs[].icon.name` → Validates all tab icons
 * - `product.homePage.newSection.customActions[].icon.name` → Validates all action icons
 * 
 * Validation Strategy:
 * -------------------
 * 1. Parse array path to identify array location and property path
 * 2. Extract array from manifest using path
 * 3. For each item in array:
 *    - Extract image reference
 *    - Validate dimensions and type (using parent ImageValidator logic)
 *    - Collect result
 * 4. Aggregate results:
 *    - ALL images must pass for overall PASS
 *    - ANY image failure causes overall FAIL
 *    - Empty array returns PASS (unless errorOnEmpty=true)
 * 
 * Configuration Example:
 * ---------------------
 * ```json
 * {
 *   "field": "product.createExperience.cards[].icon.name",
 *   "approvedDimensions": ["24x24", "32x32"],
 *   "approvedTypes": ["image/png", "image/svg+xml"],
 *   "errorOnEmpty": false
 * }
 * ```
 * 
 * Configuration Options:
 * ---------------------
 * - **field**: Array path with [] notation (required)
 *   Example: "artifacts[].icon.name"
 * 
 * - **approvedDimensions**: Allowed dimensions (optional)
 *   Default: ["16x16", "20x20", "24x24", "32x32", "40x40", "48x48", "64x64"]
 *   Example: ["24x24", "32x32"]
 * 
 * - **approvedTypes**: Allowed MIME types (optional)
 *   Default: ["image/png", "image/jpeg", "image/svg+xml"]
 *   Example: ["image/png", "image/svg+xml"]
 * 
 * - **errorOnEmpty**: Fail when array is empty (optional)
 *   Default: false (empty array returns PASS for optional fields)
 *   Set to true for required collections
 * 
 * Result Aggregation:
 * ------------------
 * - **All Pass**: status=PASS, lists all validated images
 * - **Any Fail**: status=FAIL, details which images failed
 * - **Empty Array**: 
 *   - errorOnEmpty=false → status=PASS
 *   - errorOnEmpty=true → status=FAIL
 * 
 * Example Results:
 * ---------------
 * Success (all valid):
 * ```
 * {
 *   status: 'PASS',
 *   finding: 'All 3 images validated successfully',
 *   extractedValue: '3 images found',
 *   evidence: {
 *     totalImages: 3,
 *     passedImages: 3,
 *     failedImages: 0
 *   }
 * }
 * ```
 * 
 * Failure (some invalid):
 * ```
 * {
 *   status: 'FAIL',
 *   findings: [
 *     'Image "artifacts[0].icon.name" has non-compliant dimensions: 16x16 (expected: 24x24)'
 *   ],
 *   actionsRequired: [
 *     'Resize "artifacts[0].icon.name" to approved dimensions: 24x24'
 *   ],
 *   evidence: {
 *     totalImages: 3,
 *     passedImages: 2,
 *     failedImages: 1,
 *     failures: [...]
 *   }
 * }
 * ```
 * 
 * @module validator/validators/images_validator
 * @extends ImageValidator
 */

const ImageValidator = require('./image_validator');
const TestStatus = require('./test_status');
const logger = require('../utils/logger');

/**
 * ImagesValidator
 * ===============
 * 
 * Validates multiple images from manifest arrays.
 * Extends ImageValidator to reuse single image validation logic.
 * 
 * Key Features:
 * - Array path parsing with [] notation
 * - Batch validation of image collections
 * - Result aggregation (all must pass)
 * - Empty array handling (optional vs required)
 * - Detailed failure reporting per image
 * 
 * @class ImagesValidator
 * @extends ImageValidator
 */
class ImagesValidator extends ImageValidator {
    /**
     * Create an images validator
     * @param {Object} config - Validator configuration
     */
    constructor(config = {}) {
        super(config);
        this.method = 'IMAGES'; // Override parent method name
    }

    /**
     * Perform Multiple Images Validation
     * ==================================
     * 
     * Validates all images in a manifest array against dimension and type requirements.
     * 
     * Validation Process:
     * 1. Parse array path to identify array and property locations
     * 2. Extract array from manifest using path before []
     * 3. For each array element:
     *    - Extract image reference using property path after []
     *    - Validate dimensions and MIME type (reuses parent logic)
     *    - Collect individual result
     * 4. Aggregate results:
     *    - Count total/passed/failed images
     *    - All must pass for overall PASS
     *    - Any failure causes overall FAIL
     * 5. Handle empty array based on errorOnEmpty flag
     * 
     * Array Path Examples:
     * -------------------
     * - "artifacts[].icon.name"
     *   → array: manifest.artifacts
     *   → property: icon.name from each artifact
     * 
     * - "product.createExperience.cards[].icon.name"
     *   → array: manifest.product.createExperience.cards
     *   → property: icon.name from each card
     * 
     * Error Handling:
     * --------------
     * - Missing field path → FAIL with actionsRequired
     * - Array not found in manifest → FAIL
     * - Empty array + errorOnEmpty=false → PASS (optional collection)
     * - Empty array + errorOnEmpty=true → FAIL (required collection)
     * - Any image fails validation → FAIL with details
     * 
     * Result Aggregation Logic:
     * ------------------------
     * ```
     * if (allImagesPassed) {
     *   status = PASS
     *   findings = ["All X images validated successfully"]
     *   actionsRequired = []
     * } else if (someImagesFailed) {
     *   status = FAIL
     *   findings = ["Y of X images failed validation"]
     *   actionsRequired = ["Fix failed images: [details]"]
     * } else if (emptyArray && errorOnEmpty) {
     *   status = FAIL
     *   findings = ["No images found in array"]
     * } else if (emptyArray && !errorOnEmpty) {
     *   status = PASS
     *   findings = ["No images found (optional field)"]
     * }
     * ```
     * 
     * @param {ValidatorContext} context - Validation context with manifest access
     * @param {Object} config - Method configuration from test case
     * @param {string} config.field - Array path with [] notation (required)
     * @param {string[]} config.approvedDimensions - Allowed dimensions (optional)
     * @param {string[]} config.approvedTypes - Allowed MIME types (optional)
     * @param {boolean} config.errorOnEmpty - Fail on empty array (optional, default: false)
     * @returns {Promise<Object>} - Aggregated validation result
     */
    async performValidation(context, config) {
        const fs = require('fs').promises;
        const path = require('path');
        const Jimp = require('jimp');
        
        // Extract from context
        const methodConfig = config;
        const approvedDimensions = methodConfig?.approvedDimensions || this.defaultApprovedDimensions;
        const approvedTypes = methodConfig?.approvedTypes || this.defaultApprovedTypes;
        const errorOnEmpty = methodConfig?.errorOnEmpty !== undefined ? methodConfig.errorOnEmpty : false;
        const manifest = context.manifest;
        const fieldPath = methodConfig?.field || config?.config?.field;

        // Check if field path is provided
        if (!fieldPath) {
            return {
                status: TestStatus.FAIL,
                findings: ['Images validation error: field path not provided'],
                evidence: 'config.field is missing',
                actionsRequired: ['Provide field path in configuration (e.g., "product.createExperience.cards[].icon.name")'],
                extractedValue: null,
                approvedDimensions: approvedDimensions
            };
        }
        
        const result = {
            status: TestStatus.PENDING,
            findings: [],
            evidence: '',
            actionsRequired: [],
            extractedValue: null,
            approvedDimensions: approvedDimensions
        };

        try {
            // Extract image references from array path
            const imageReferences = this.extractImagesFromArrayPath(manifest, fieldPath);

            if (!imageReferences || imageReferences.length === 0) {
                result.extractedValue = `0 images found at ${fieldPath}`;
                
                if (errorOnEmpty) {
                    result.status = TestStatus.FAIL;
                    result.findings = [`No images found at path: ${fieldPath}`];
                    result.evidence = 'Array path returned no image references - this is configured as an error';
                    result.actionsRequired = ['Add images at the specified path or verify field path in test configuration'];
                } else {
                    result.status = TestStatus.PASS;
                    result.findings = [`No images found at path: ${fieldPath} (optional field)`];
                    result.evidence = 'Array path returned no image references - this is acceptable for optional fields';
                    result.actionsRequired = [];
                }
                return result;
            }

            result.extractedValue = `${imageReferences.length} images found at ${fieldPath}`;
            logger.info(`[${this.validatorName}] Found ${imageReferences.length} images to validate at path: ${fieldPath}`);

            // Track validation results for all images
            const validationResults = {
                totalImages: imageReferences.length,
                passedImages: 0,
                failedImages: 0,
                imageResults: []
            };

            // Validate each image
            for (let i = 0; i < imageReferences.length; i++) {
                const imageReference = imageReferences[i];
                const imageResult = await this.validateSingleImageReference(
                    imageReference,
                    manifest,
                    context,
                    approvedDimensions,
                    approvedTypes,
                    i
                );
                
                validationResults.imageResults.push(imageResult);

                if (TestStatus.isPassing(imageResult.status)) {
                    validationResults.passedImages++;
                } else {
                    validationResults.failedImages++;
                }
            }

            // Determine overall status
            if (validationResults.failedImages === 0) {
                result.status = TestStatus.PASS;
                result.findings = [`All ${validationResults.totalImages} images validated successfully`];
                result.evidence = `All images at path "${fieldPath}" have approved dimensions and types`;
                result.actionsRequired = [];
            } else {
                result.status = TestStatus.FAIL;
                
                // Each failed image is a separate finding
                result.findings = [];
                result.actionsRequired = [];
                const failedImages = validationResults.imageResults.filter(img => TestStatus.isFailing(img.status));
                
                failedImages.forEach(img => {
                    if (img.actualDimensions && !approvedDimensions.includes(img.actualDimensions)) {
                        result.findings.push(`Image "${img.name}" has non-compliant dimensions: ${img.actualDimensions} (expected: ${approvedDimensions.join(', ')})`);
                        result.actionsRequired.push(`Resize "${img.name}" to approved dimensions: ${approvedDimensions.join(', ')}`);
                    }
                    if (img.actualType && !approvedTypes.includes(img.actualType)) {
                        result.findings.push(`Image "${img.name}" has non-compliant format: ${img.actualType} (expected: ${approvedTypes.join(', ')})`);
                        result.actionsRequired.push(`Convert "${img.name}" to approved format: ${approvedTypes.join(', ')}`);
                    }
                });
                
                // Build detailed evidence
                const evidenceLines = [];
                evidenceLines.push(`Field path: ${fieldPath}`);
                evidenceLines.push(`Total images: ${validationResults.totalImages}`);
                evidenceLines.push(`Passed: ${validationResults.passedImages}`);
                evidenceLines.push(`Failed: ${validationResults.failedImages}`);
                evidenceLines.push('');
                
                // Add details for failed images
                if (failedImages.length > 0) {
                    evidenceLines.push('❌ Failed Images:');
                    failedImages.forEach(img => {
                        evidenceLines.push(`  - "${img.name}": ${img.issue}`);
                        if (img.actualDimensions) {
                            evidenceLines.push(`    Actual dimensions: ${img.actualDimensions} (Expected: ${approvedDimensions.join(', ')})`);
                        }
                        if (img.actualType) {
                            evidenceLines.push(`    Actual type: ${img.actualType} (Expected: ${approvedTypes.join(', ')})`);
                        }
                    });
                }
                
                // Add summary of passing images
                if (validationResults.passedImages > 0) {
                    evidenceLines.push('');
                    evidenceLines.push(`✅ ${validationResults.passedImages} images passed validation`);
                }
                
                result.evidence = evidenceLines.join('\n');
            }

            return result;

        } catch (error) {
            result.status = TestStatus.FAIL;
            result.findings = [`Images validation error: ${error.message}`];
            result.evidence = error.stack;
            result.actionsRequired = ['Review images validation configuration and ensure Jimp library is available'];
            return result;
        }
    }

    /**
     * Extract image references from an array path
     * @param {Object} manifest - Workload manifest
     * @param {string} fieldPath - Field path with array notation (e.g., "product.cards[].icon.name")
     * @returns {Array<string>} - Array of image references
     */
    extractImagesFromArrayPath(manifest, fieldPath) {
        try {
            // Split path into segments
            const segments = fieldPath.split('.');
            const imageReferences = [];

            // Navigate through the path
            let current = manifest;
            let arraySegmentIndex = -1;

            // Find the array segment
            for (let i = 0; i < segments.length; i++) {
                const segment = segments[i];
                
                if (segment.includes('[]')) {
                    arraySegmentIndex = i;
                    const arrayKey = segment.replace('[]', '');
                    current = current[arrayKey];
                    break;
                } else {
                    current = current?.[segment];
                }
            }

            // If we didn't find an array or current is not an array, return empty
            if (!Array.isArray(current)) {
                return [];
            }

            // Get remaining path after array
            const remainingPath = segments.slice(arraySegmentIndex + 1);

            // Extract image reference from each array item
            for (const item of current) {
                let value = item;
                
                // Navigate remaining path
                for (const key of remainingPath) {
                    value = value?.[key];
                }

                if (value && typeof value === 'string') {
                    imageReferences.push(value);
                }
            }

            return imageReferences;

        } catch (error) {
            logger.info(`[${this.validatorName}] Path not found in manifest: ${error.message}`);
            return [];
        }
    }

    /**
     * Validate a single image reference
     * @param {string} imageReference - Image reference name
     * @param {Object} manifest - Workload manifest
     * @param {string} validationDir - Validation directory
     * @param {Array<string>} approvedDimensions - Approved dimensions
     * @param {Array<string>} approvedTypes - Approved types
     * @param {number} index - Image index in array
     * @returns {Promise<Object>}
     */
    async validateSingleImageReference(imageReference, manifest, context, approvedDimensions, approvedTypes, index) {
        const fs = require('fs').promises;
        const path = require('path');
        const Jimp = require('jimp');

        const result = {
            name: imageReference,
            index: index,
            status: TestStatus.PENDING,
            issue: null,
            actualDimensions: null,
            actualType: null
        };

        try {
            // Find the image in assetsV2.images
            const imageAsset = this.findImageInAssets(imageReference, manifest);
            
            if (!imageAsset) {
                result.status = TestStatus.FAIL;
                result.issue = 'Image not found in assetsV2.images';
                return result;
            }

            // Check if dataUrl exists
            if (!imageAsset.dataUrl) {
                result.status = TestStatus.FAIL;
                result.issue = 'Image has no dataUrl';
                return result;
            }

            // Extract base64 data and format
            const dataUrlMatch = imageAsset.dataUrl.match(/^data:(image\/[\w+]+);base64,(.+)$/);
            if (!dataUrlMatch) {
                result.status = TestStatus.FAIL;
                result.issue = 'Invalid dataUrl format';
                return result;
            }

            const imageFormat = dataUrlMatch[1];
            const base64Data = dataUrlMatch[2];
            const imageType = imageFormat; // Already includes "image/" prefix from regex

            result.actualType = imageType;

            // Check if image type is approved
            const isTypeApproved = approvedTypes.includes(imageType);

            // Save image to Assets folder
            const assetsDir = await context.getAssetsDirectory();
            await fs.mkdir(assetsDir, { recursive: true });
            
            const imageFileName = `${imageReference.replace(/[^a-zA-Z0-9._-]/g, '_')}_${index}.${imageFormat.split('/')[1]}`;
            const imageFilePath = path.join(assetsDir, imageFileName);
            
            // Decode and save base64 image
            const imageBuffer = Buffer.from(base64Data, 'base64');
            await fs.writeFile(imageFilePath, imageBuffer);

            // Load image and check dimensions using Jimp
            const image = await Jimp.read(imageFilePath);
            const actualWidth = image.bitmap.width;
            const actualHeight = image.bitmap.height;
            const actualDimensions = `${actualWidth}x${actualHeight}`;

            result.actualDimensions = actualDimensions;

            // Check if dimensions are approved
            const isDimensionApproved = approvedDimensions.includes(actualDimensions);

            // Validate both dimensions and type
            if (isDimensionApproved && isTypeApproved) {
                result.status = TestStatus.PASS;
                result.issue = null;
            } else {
                result.status = TestStatus.FAIL;
                const issues = [];
                if (!isDimensionApproved) {
                    issues.push(`dimensions ${actualDimensions} not in approved list [${approvedDimensions.join(', ')}]`);
                }
                if (!isTypeApproved) {
                    issues.push(`type ${imageType} not in approved list [${approvedTypes.join(', ')}]`);
                }
                result.issue = issues.join(', ');
            }

            return result;

        } catch (error) {
            result.status = TestStatus.FAIL;
            result.issue = `Validation error: ${error.message}`;
            return result;
        }
    }
}

module.exports = ImagesValidator;
