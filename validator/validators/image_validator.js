/**
 * Image Validator Module
 * ======================
 * 
 * Validates image dimensions and types against Microsoft Fabric standards.
 * Directly extracts image references from manifest and validates them.
 * 
 * Purpose:
 * --------
 * Ensures workload images meet Fabric visual standards:
 * - Correct dimensions (icons, banners, etc.)
 * - Approved file types (PNG, JPEG, SVG)
 * - Image accessibility and quality
 * - Consistent sizing across workloads
 * 
 * Validation Flow:
 * ---------------
 * 1. Extract image reference from manifest using field path
 * 2. Resolve image URL (absolute or relative to assets directory)
 * 3. Download image to temporary location
 * 4. Validate MIME type (image/png, image/jpeg, image/svg+xml)
 * 5. Validate dimensions using Jimp library
 * 6. Compare against approved dimensions list
 * 7. Return result with actual dimensions for audit trail
 * 
 * Image Reference Extraction:
 * --------------------------
 * Extracts image references DIRECTLY from manifest using field paths:
 * - Uses config.field to locate image reference in manifest
 * - Supports dot-notation paths (e.g., "product.icon.name")
 * - Handles nested objects (e.g., "product.productDetail.icon.name")
 * - No dependency on other validators
 * 
 * Approved Microsoft Fabric Standards:
 * ------------------------------------
 * **Default Approved Dimensions**:
 * - 16x16, 20x20, 24x24 (small icons)
 * - 32x32, 40x40, 48x48 (medium icons)
 * - 64x64 (large icons)
 * - 240x240 (product/workload icons)
 * - 1920x240 (banner images)
 * 
 * **Approved File Types**:
 * - image/png (preferred for icons with transparency)
 * - image/jpeg (photos, screenshots)
 * - image/svg+xml (scalable vector graphics)
 * 
 * Configuration Example:
 * ---------------------
 * ```json
 * {
 *   "field": "product.icon.name",
 *   "approvedDimensions": ["240x240"],
 *   "approvedTypes": ["image/png", "image/svg+xml"]
 * }
 * ```
 * 
 * Common Use Cases:
 * ----------------
 * - Product icon validation (240x240 pixels)
 * - Favicon validation (16x16, 32x32 pixels)
 * - Banner image validation (1920x240 pixels)
 * - Artifact icons (24x24, 32x32 pixels)
 * - Tab icons (20x20, 24x24 pixels)
 * 
 * Image Resolution:
 * ----------------
 * Handles both absolute and relative image references:
 * - **Absolute URLs**: https://example.com/icon.png
 * - **Relative paths**: icon.png (resolved to assets directory)
 * - **Asset directory**: Located via ValidationContext.getAssetsDirectory()
 * 
 * Error Handling:
 * --------------
 * Returns detailed error information for:
 * - Missing image references in manifest
 * - Image download failures (404, timeout, etc.)
 * - Invalid MIME types
 * - Incorrect dimensions
 * - Corrupt or unreadable images
 * 
 * @module validator/validators/image_validator
 * @extends BaseValidator
 */

const BaseValidator = require('./base_validator');
const https = require('https');
const http = require('http');
const { URL } = require('url');
const TestStatus = require('./test_status');
const logger = require('../utils/logger');

/**
 * ImageValidator
 * ==============
 * 
 * Validates single images from manifest against dimension and type requirements.
 * Uses Jimp for image dimension detection and validation.
 * 
 * Key Features:
 * - Direct manifest extraction (no validator dependencies)
 * - Dimension validation with Jimp
 * - MIME type validation
 * - Detailed error messages with actual dimensions
 * - Supports absolute and relative image paths
 * 
 * @class ImageValidator
 * @extends BaseValidator
 */
class ImageValidator extends BaseValidator {
    /**
     * Create an image validator
     * @param {Object} config - Validator configuration
     */
    constructor(config = {}) {
        super('IMAGE', config);
        
        // Microsoft Fabric approved image dimensions (default)
        this.defaultApprovedDimensions = ["16x16", "20x20", "24x24", "32x32", "40x40", "48x48", "64x64"];
        this.defaultApprovedTypes = ["image/png", "image/jpeg", "image/svg+xml"];
    }

    /**
     * Perform Image Validation
     * ========================
     * 
     * Validates a single image from manifest against dimension and type requirements.
     * 
     * Validation Steps:
     * 1. Extract image reference from manifest using config.field path
     * 2. Resolve image URL (absolute or relative to assets directory)
     * 3. Download image to temporary file
     * 4. Read image with Jimp to get dimensions and MIME type
     * 5. Validate MIME type against approved types list
     * 6. Validate dimensions against approved dimensions list
     * 7. Cleanup temporary file
     * 8. Return result with status and actual dimensions
     * 
     * Image Reference Resolution:
     * --------------------------
     * - Extracts image reference directly from manifest (no validator dependencies)
     * - Uses config.field path (e.g., "product.icon.name")
     * - Handles absolute URLs (http/https) and relative paths
     * - Resolves relative paths to assets directory
     * 
     * Configuration Parameters:
     * ------------------------
     * @param {string} config.field - Manifest field path to image reference (required)
     * @param {string[]} config.approvedDimensions - Allowed dimensions like ["240x240"] (optional, uses defaults)
     * @param {string[]} config.approvedTypes - Allowed MIME types (optional, uses defaults)
     * 
     * Return Values:
     * -------------
     * Success (dimensions match):
     * {
     *   status: 'PASS',
     *   findings: ['Image dimensions 240x240 match approved dimensions'],
     *   extractedValue: 'icon.png',
     *   evidence: { actualDimensions: '240x240', mimeType: 'image/png' }
     * }
     * 
     * Failure (dimensions don't match):
     * {
     *   status: 'FAIL',
     *   findings: ['Image dimensions 200x200 do not match approved dimensions'],
     *   actionsRequired: ['Resize image to approved dimensions: 240x240'],
     *   extractedValue: 'icon.png',
     *   evidence: { actualDimensions: '200x200', approvedDimensions: ['240x240'] }
     * }
     * 
     * Error (image not found):
     * {
     *   status: 'FAIL',
     *   findings: ['Image reference not found in manifest'],
     *   actionsRequired: ['Add image reference to manifest field: product.icon.name']
     * }
     * 
     * @param {ValidatorContext} context - Validation context with manifest and assets
     * @param {Object} config - Method configuration from test case
     * @returns {Promise<Object>} - Validation result object
     */
    async performValidation(context, config) {
        const fs = require('fs').promises;
        const path = require('path');
        const Jimp = require('jimp');
        
        // Extract from context
        const approvedDimensions = config?.approvedDimensions || this.defaultApprovedDimensions;
        const approvedTypes = config?.approvedTypes || this.defaultApprovedTypes;
        const manifest = await context.getManifest();
        
        const result = {
            status: TestStatus.PENDING,
            findings: [],
            evidence: '',
            actionsRequired: [],
            extractedValue: null,
            approvedDimensions: approvedDimensions
        };

        try {
            let imageReference = null;
            // If not found, try to get it directly from manifest using config field path
            if (config?.field) {
                imageReference = this.extractManifestValue(manifest, config.field);
            }

            if (!imageReference) {
                result.status = TestStatus.FAIL;
                result.findings = ['No image reference found in manifest'];
                result.evidence = 'Could not extract image reference from MANIFEST validator or config field path';
                result.actionsRequired = ['Verify image field path in test configuration or ensure MANIFEST validator runs first'];
                return result;
            }

            result.extractedValue = imageReference;

            // Find the image in assetsV2.images
            const imageAsset = this.findImageInAssets(imageReference, manifest);
            
            if (!imageAsset) {
                result.status = TestStatus.FAIL;
                result.findings = [`Image "${imageReference}" not found in assetsV2.images`];
                result.evidence = 'Image reference exists but asset data not found in manifest';
                
                // Enhanced: Check if image exists in original assets (subfolders)
                try {
                    const referenceImage = await this.findReferenceImageInAssets(imageReference);
                    if (referenceImage) {
                        result.findings.push(`Found reference image: ${referenceImage.filename} in ${referenceImage.source}`);
                        result.evidence += ` | Reference available: ${referenceImage.path}`;
                        result.actionsRequired = [
                            'Ensure image is properly registered in assetsV2.images array',
                            `Consider using reference image from: ${referenceImage.source}/${referenceImage.filename}`
                        ];
                    } else {
                        result.actionsRequired = [
                            'Ensure image is properly registered in assetsV2.images array',
                            'Check available reference images in specifications/originalAssets/'
                        ];
                    }
                } catch (error) {
                    result.actionsRequired = ['Ensure image is properly registered in assetsV2.images array'];
                }
                
                return result;
            }

            // Check if dataUrl exists
            if (!imageAsset.dataUrl) {
                result.status = TestStatus.FAIL;
                result.findings = [`Image "${imageReference}" found but has no dataUrl`];
                result.evidence = 'Image asset missing base64 encoded image data';
                result.actionsRequired = ['Ensure image has valid dataUrl with base64 encoded image'];
                return result;
            }

            // Extract base64 data and format
            const dataUrlMatch = imageAsset.dataUrl.match(/^data:image\/(\w+);base64,(.+)$/);
            if (!dataUrlMatch) {
                result.status = TestStatus.FAIL;
                result.findings = ['Invalid dataUrl format'];
                result.evidence = `dataUrl does not match expected format: ${imageAsset.dataUrl.substring(0, 50)}...`;
                result.actionsRequired = ['Ensure dataUrl is in format: data:image/{format};base64,{data}'];
                return result;
            }

            const imageFormat = dataUrlMatch[1];
            const base64Data = dataUrlMatch[2];
            const imageType = `image/${imageFormat}`;

            // Check if image type is approved
            const isTypeApproved = approvedTypes.includes(imageType);

            // Save image to Assets folder
            const assetsDir = await context.getAssetsDirectory();
            await fs.mkdir(assetsDir, { recursive: true });
            
            const imageFileName = `${imageReference.replace(/[^a-zA-Z0-9._-]/g, '_')}.${imageFormat}`;
            const imageFilePath = path.join(assetsDir, imageFileName);
            
            // Decode and save base64 image
            const imageBuffer = Buffer.from(base64Data, 'base64');
            await fs.writeFile(imageFilePath, imageBuffer);

            // Load image and check dimensions using Jimp
            const image = await Jimp.read(imageFilePath);
            const actualWidth = image.bitmap.width;
            const actualHeight = image.bitmap.height;
            const actualDimensions = `${actualWidth}x${actualHeight}`;

            // Check if dimensions are approved (approvedDimensions are now strings like "16x16", "20x20", "1920x240" etc.)
            const isDimensionApproved = approvedDimensions.includes(actualDimensions);

            // Validate both dimensions and type
            if (isDimensionApproved && isTypeApproved) {
                result.status = TestStatus.PASS;
                result.findings = [`Image "${imageReference}" has approved dimensions and type: ${actualDimensions}, ${imageType}`];
                result.evidence = `Format: ${imageType}, Dimensions: ${actualDimensions}`;
                result.actionsRequired = [];
            } else {
                result.status = TestStatus.FAIL;
                result.findings = [];
                result.actionsRequired = [];
                
                // Each issue is a separate finding
                if (!isDimensionApproved) {
                    result.findings.push(`Image "${imageReference}" has non-compliant dimensions: ${actualDimensions} (approved: ${approvedDimensions.join(', ')})`);
                    result.actionsRequired.push(`Resize image to approved dimensions: ${approvedDimensions.join(', ')}`);
                }
                if (!isTypeApproved) {
                    result.findings.push(`Image "${imageReference}" has non-compliant type: ${imageType} (approved: ${approvedTypes.join(', ')})`);
                    result.actionsRequired.push(`Convert image to approved type: ${approvedTypes.join(', ')}`);
                }
                
                result.evidence = `Actual: ${actualDimensions}, Type: ${imageType}, Approved dimensions: ${approvedDimensions.join(', ')}, Approved types: ${approvedTypes.join(', ')}`;
            }

            return result;

        } catch (error) {
            result.status = TestStatus.FAIL;
            result.findings = [`Image validation error: ${error.message}`];
            result.evidence = error.stack;
            result.actionsRequired = ['Review image validation configuration and ensure Jimp library is available'];
            return result;
        }
    }

    /**
     * Validate a single image reference
     * @param {Object} imageRef - Image reference object
     * @param {Object} manifest - Full manifest for assetsV2 lookup
     * @param {Array<number>} approvedDimensions - Approved dimension sizes
     * @returns {Promise<Object>} - Validation result
     */
    async validateSingleImage(imageRef, manifest, approvedDimensions) {
        const result = {
            path: imageRef.path,
            field: imageRef.field,
            type: imageRef.type,
            compliant: false,
            issue: null,
            actualDimensions: null
        };

        try {
            // First check if image exists in assetsV2.images
            const imageAsset = this.findImageInAssets(imageRef.path, manifest);
            
            if (!imageAsset) {
                result.issue = 'Image not found in assetsV2.images';
                logger.debug(`   ❌ ${imageRef.type} (${imageRef.field}): Not found in assets`);
                return result;
            }

            // Extract dimensions from the image name or asset properties
            const dimensions = this.extractDimensionsFromImage(imageAsset, imageRef);
            
            if (!dimensions) {
                result.issue = 'Unable to determine image dimensions';
                logger.debug(`   ❌ ${imageRef.type} (${imageRef.field}): Dimensions unknown`);
                return result;
            }

            result.actualDimensions = dimensions;

            // Check if dimensions are approved
            const isApproved = approvedDimensions.includes(dimensions.width) && 
                              approvedDimensions.includes(dimensions.height) &&
                              dimensions.width === dimensions.height; // Images should be square

            if (isApproved) {
                result.compliant = true;
                logger.debug(`   ✅ ${imageRef.type} (${imageRef.field}): ${dimensions.width}x${dimensions.height}px - COMPLIANT`);
            } else {
                result.issue = `Invalid dimensions: ${dimensions.width}x${dimensions.height}px (approved: ${approvedDimensions.join(', ')}px square)`;
                logger.debug(`   ❌ ${imageRef.type} (${imageRef.field}): ${dimensions.width}x${dimensions.height}px - NON-COMPLIANT`);
            }

            return result;

        } catch (error) {
            result.issue = `Validation error: ${error.message}`;
            logger.debug(`   ❌ ${imageRef.type} (${imageRef.field}): Error - ${error.message}`);
            return result;
        }
    }

    /**
     * Find image in assetsV2.images
     * @param {string} imagePath - Image path/name
     * @param {Object} manifest - Workload manifest
     * @returns {Object|null} - Image asset or null
     */
    findImageInAssets(imagePath, manifest) {
        if (!manifest?.assetsV2?.images || !Array.isArray(manifest.assetsV2.images)) {
            return null;
        }

        // Try exact match first
        let imageAsset = manifest.assetsV2.images.find(img => img.name === imagePath);
        
        // If not found, try without extension
        if (!imageAsset) {
            const pathWithoutExt = imagePath.replace(/\.[^/.]+$/, '');
            imageAsset = manifest.assetsV2.images.find(img => 
                img.name === pathWithoutExt || 
                img.name.startsWith(pathWithoutExt + '.')
            );
        }

        return imageAsset;
    }

    /**
     * Find reference image in original assets directories (including subfolders)
     * @param {string} imageName - Image filename to search for
     * @returns {Promise<Object|null>} - {path, directory, exists} or null
     */
    async findReferenceImageInAssets(imageName) {
        const fs = require('fs').promises;
        const path = require('path');
        
        try {
            // Get all asset directories to search
            const ValidationContext = require('../orchestrators/validation_context');
            const assetDirectories = ValidationContext.getAllOriginalAssetsDirectories();
            
            // Search each directory for the image
            for (const directory of assetDirectories) {
                try {
                    // Check if directory exists
                    await fs.access(directory);
                    
                    // Get all files in directory
                    const files = await fs.readdir(directory);
                    
                    // Look for exact match or case-insensitive match
                    const exactMatch = files.find(file => file === imageName);
                    if (exactMatch) {
                        const fullPath = path.join(directory, exactMatch);
                        return {
                            path: fullPath,
                            directory: directory,
                            filename: exactMatch,
                            exists: true,
                            source: path.basename(directory) === 'originalAssets' ? 'base' : path.basename(directory)
                        };
                    }
                    
                    // Try case-insensitive match
                    const caseInsensitiveMatch = files.find(file => 
                        file.toLowerCase() === imageName.toLowerCase()
                    );
                    if (caseInsensitiveMatch) {
                        const fullPath = path.join(directory, caseInsensitiveMatch);
                        return {
                            path: fullPath,
                            directory: directory,
                            filename: caseInsensitiveMatch,
                            exists: true,
                            source: path.basename(directory) === 'originalAssets' ? 'base' : path.basename(directory),
                            note: 'Case-insensitive match'
                        };
                    }
                    
                } catch (dirError) {
                    // Directory doesn't exist or can't be accessed, continue to next
                    continue;
                }
            }
            
            return null; // Image not found in any directory
            
        } catch (error) {
            logger.error(`Error searching for reference image ${imageName}:`, error.message);
            return null;
        }
    }

    /**
     * Get available reference images from all asset directories
     * @returns {Promise<Object>} Object with base and subfolder image listings
     */
    async getAvailableReferenceImages() {
        const fs = require('fs').promises;
        const path = require('path');
        
        try {
            const ValidationContext = require('../orchestrators/validation_context');
            const assetsPaths = ValidationContext.getOriginalAssetsPaths();
            const result = {
                base: [],
                subfolders: {}
            };
            
            // Get images from base directory
            try {
                await fs.access(assetsPaths.base);
                const baseFiles = await fs.readdir(assetsPaths.base);
                result.base = baseFiles.filter(file => {
                    const ext = path.extname(file).toLowerCase();
                    return ['.png', '.jpg', '.jpeg', '.gif', '.svg', '.ico', '.webp'].includes(ext);
                });
            } catch (error) {
                // Base directory doesn't exist or no access
            }
            
            // Get images from subfolders
            for (const subfolderPath of assetsPaths.subfolders) {
                try {
                    await fs.access(subfolderPath);
                    const subfolderFiles = await fs.readdir(subfolderPath);
                    const imageFiles = subfolderFiles.filter(file => {
                        const ext = path.extname(file).toLowerCase();
                        return ['.png', '.jpg', '.jpeg', '.gif', '.svg', '.ico', '.webp'].includes(ext);
                    });
                    
                    const folderName = path.basename(subfolderPath);
                    result.subfolders[folderName] = imageFiles;
                    
                } catch (error) {
                    // Subfolder doesn't exist or no access
                }
            }
            
            return result;
            
        } catch (error) {
            logger.error('Error getting available reference images:', error.message);
            return { base: [], subfolders: {} };
        }
    }

    /**
     * Extract dimensions from image asset
     * @param {Object} imageAsset - Image asset from assetsV2.images
     * @param {Object} imageRef - Original image reference
     * @returns {Object|null} - {width, height} or null
     */
    extractDimensionsFromImage(imageAsset, imageRef) {
        // Method 1: Check if dimensions are in the imageRef
        if (imageRef.dimensions) {
            const match = imageRef.dimensions.match(/(\d+)x(\d+)/);
            if (match) {
                return { width: parseInt(match[1]), height: parseInt(match[2]) };
            }
        }

        // Method 2: Check if dimensions are in the asset properties
        if (imageAsset.width && imageAsset.height) {
            return { width: imageAsset.width, height: imageAsset.height };
        }

        // Method 3: Try to extract from image name (e.g., "icon_24.svg" or "icon24x24.png")
        const nameMatch = imageAsset.name.match(/(\d+)x(\d+)/) || 
                         imageAsset.name.match(/_(\d+)\./);
        
        if (nameMatch) {
            if (nameMatch.length === 3) {
                // Format: 24x24
                return { width: parseInt(nameMatch[1]), height: parseInt(nameMatch[2]) };
            } else if (nameMatch.length === 2) {
                // Format: _24 (assume square)
                const size = parseInt(nameMatch[1]);
                return { width: size, height: size };
            }
        }

        return null;
    }

    /**
     * Update summary counters
     * @param {Object} summary - Summary object
     * @param {string} status - Test status
     */
    updateSummary(summary, status) {
        summary.totalTests++;
        if (TestStatus.isPassing(status)) summary.passedTests++;
        else if (TestStatus.isFailing(status)) summary.failedTests++;
        else if (TestStatus.isWarning(status)) summary.warningTests++;
        else if (TestStatus.isIgnored(status)) summary.ignoredTests++;
        else summary.skippedTests++;
    }

    /**
     * Calculate overall validation status
     * @param {Object} summary - Summary object
     * @returns {string} - Overall status
     */
    calculateOverallStatus(summary) {
        if (summary.failedTests > 0) return TestStatus.FAIL;
        if (summary.warningTests > 0) return TestStatus.WARNING;
        if (summary.passedTests === summary.totalTests) return TestStatus.PASS;
        return TestStatus.INCOMPLETE;
    }

    /**
     * Create Documentation for Image Validation
     * =========================================
     * 
     * Generates comprehensive documentation for image validation based on the
     * specific configuration. Explains image dimension requirements and validation approach.
     * 
     * @param {ValidatorContext} context - Validation context with test case and config
     * @param {Object} config - Image validation configuration
     * @returns {Promise<Object>} - Documentation object
     */
    async createDocumentation(context, config) {
        const imageType = config.imageType;
        const expectedDimensions = config.expectedDimensions || [];
        const manifestFieldPath = config.manifestFieldPath || config.field;
        
        // Build description
        let description = `Make sure the image in the manifest is aligned with the requirements`;
        
        // Build requirements list
        const requirements = [
            'Image file must exist and be accessible',
            'Image file must not be corrupted or invalid'
        ];
        
        if(imageType){
            requirements.push(`Image must be of the following types: ${imageType}`)
        } else {
            requirements.push(`Image must be of the following types: ${this.defaultApprovedTypes.join(", ")}`)
        }
        
        if (expectedDimensions.length === 2) {
            requirements.push(`Image dimensions must be exactly ${expectedDimensions[0]}x${expectedDimensions[1]}px`);
            if (expectedDimensions[0] === expectedDimensions[1]) {
                requirements.push('Image must be square (equal width and height)');
            }
        } else if (expectedDimensions.length > 0) {
            requirements.push(`Image must match one of the approved dimensions: ${expectedDimensions.join(', ')}px square`);
        } else {
            requirements.push(`Image must be aligned with one of the formats: ${this.defaultApprovedDimensions.join(', ')}`);
        }

        requirements.push('Image should be optimized for web delivery');
               
        return {
            method: 'IMAGE',
            description,
            requirements,
        };
    }
}

module.exports = ImageValidator;
