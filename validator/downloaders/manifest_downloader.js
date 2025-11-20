/**
 * Manifest Downloader
 * Downloads workload manifests from Microsoft Fabric using shared browser session
 * Uses BrowserManager singleton for consistent browser management
 */

const fs = require('fs').promises;
const path = require('path');
const ValidationContext = require('../orchestrators/validation_context');
const BrowserManager = require('../utils/browser_manager');
const config = require('../config');
const logger = require('../utils/logger');
const Spinner = require('../utils/spinner');

class ManifestDownloader {
    constructor(options = {}) {
        this.options = {
            captureTimeout: 60000,
            ...options
        };
        
        this.browserManager = new BrowserManager();
        this.capturedData = {
            discover: null,
            manifests: {},
            networkRequests: []
        };
        
        this.requestMap = new Map();
        
        // Early exit optimization flags
        this.targetWorkloadName = null;
        this.targetManifestFound = false;
        
        // Promise resolvers for event-based waiting
        this.eventWaiters = {
            discoverReceived: null,
            manifestsReceived: new Map()
        };
    }

    /**
     * Download manifest for a specific workload
     * @param {string} workloadName - Workload identifier  
     * @param {string} outputDir - Output directory for manifest file
     * @returns {Promise<Object>} Manifest data
     */
    async downloadManifest(workloadName, outputDir) {
        const spinner = new Spinner(`Downloading manifest for ${workloadName}...`);
        
        try {
            logger.browserInfo(`\n📎 Starting manifest download for: ${workloadName}\n`);

            // Store target workload name for early exit optimization
            this.targetWorkloadName = workloadName;

            // Get CDP client from browser manager
            spinner.start();
            spinner.updateMessage(`Connecting to browser for ${workloadName}...`);
            logger.browserInfo(`🔌 Connecting to browser...`);
            const cdpClient = await this.browserManager.getCDPClient();
            logger.browserInfo('✅ DevTools Protocol connected');

            // Set up network monitoring
            spinner.updateMessage(`Setting up network monitoring for ${workloadName}...`);
            await this._setupNetworkMonitoring(cdpClient);

            // Navigate and capture manifest
            spinner.updateMessage(`Capturing manifest data for ${workloadName}...`);
            await this._captureManifestData(cdpClient, workloadName);

            // Process captured data
            spinner.updateMessage(`Processing manifest data for ${workloadName}...`);
            const manifest = this._extractManifest(workloadName);
            
            if (!manifest) {
                spinner.fail(`Manifest not found for workload: ${workloadName}`);
                throw new Error(`Manifest not found for workload: ${workloadName}`);
            }

            // Save manifest to file
            spinner.updateMessage(`Saving manifest file for ${workloadName}...`);
            await this._saveManifest(workloadName, manifest, outputDir);
            
            // Add extension information to metadata if output directory is provided
            if (outputDir) {
                spinner.updateMessage(`Adding extension metadata for ${workloadName}...`);
                const metadataPath = path.join(outputDir, `${workloadName}_Metadata.json`);
                await this.addExtensionInformationToMetadata(workloadName, metadataPath);
            }
            
            spinner.succeed(`Manifest downloaded successfully for ${workloadName}`);
            logger.browserInfo(`✅ Manifest downloaded successfully for ${workloadName}`);
            return manifest;

        } catch (error) {
            spinner.fail(`Failed to download manifest: ${error.message}`);
            logger.browserError(`❌ Failed to download manifest: ${error.message}`);
            
            // Clean up any pending waiters on error (especially timeout)
            if (this.eventWaiters.discoverReceived) {
                delete this.eventWaiters.discoverReceived;
            }
            if (this.eventWaiters.manifestReceived) {
                delete this.eventWaiters.manifestReceived;
            }
            
            throw error;
        }
    }

    /**
     * Set up network monitoring for manifest capture
     * @param {Object} client - CDP client
     * @private
     */
    async _setupNetworkMonitoring(client) {
        const { Network } = client;
        
        // Enable network tracking without interference
        await Network.enable();
        // Don't use request interception as it can block page loading
        logger.browserDebug(`🔧 Network monitoring enabled at ${new Date().toISOString()}`);
        
        // Track pending requests to capture bodies when loading finishes
        const pendingRequests = new Map();
        
        // Capture request initiation for tracking
        Network.requestWillBeSent((params) => {
            const { requestId, request } = params;
            const url = request.url;
            
            if (url.includes('/metadata/extensions/manifests/') || url.includes('/metadata/extensions/discover')) {
                pendingRequests.set(requestId, { 
                    url, 
                    timestamp: Date.now(),
                    objectId: this._extractObjectIdFromUrl(url)
                });
                
                if (url.includes('/metadata/extensions/manifests/')) {
                    logger.browserInfo(`📡 Manifest API request started: ${url}`);
                }
            }
        });
        
        // Capture when loading finishes to get the complete response
        Network.loadingFinished(async (params) => {
            const { requestId } = params;
            const requestInfo = pendingRequests.get(requestId);
            
            if (!requestInfo) return;
            
            try {
                const body = await Network.getResponseBody({ requestId });
                
                if (body.body) {
                    const url = requestInfo.url;
                    const objectId = requestInfo.objectId;
                    
                    // Handle discover API
                    if (url.includes('/metadata/extensions/discover')) {
                        logger.browserInfo('🎯 Captured discover API response');
                        this.capturedData.discover = JSON.parse(body.body);
                        
                        if (this.eventWaiters.discoverReceived) {
                            this.eventWaiters.discoverReceived.resolve(this.capturedData.discover);
                            this.eventWaiters.discoverReceived = null;
                        }
                    }
                    
                    // Handle manifest API
                    else if (url.includes('/metadata/extensions/manifests/')) {
                        try {
                            const manifestData = JSON.parse(body.body);
                            
                            // Extract product name
                            const productName = manifestData.product?.name || 'Unknown';
                            logger.browserInfo(`📄 Found manifest for product: ${productName} (ObjectId: ${objectId})`);
                            
                            // Store using product name as key
                            this.capturedData.manifests[productName] = manifestData;
                            
                            // Also store by ObjectId
                            if (objectId) {
                                this.capturedData.manifests[objectId] = manifestData;
                                logger.browserDebug(`📄 Also stored by ObjectId: ${objectId}`);
                            }
                            
                            logger.browserInfo(`📄 ✅ Captured manifest for product: ${productName}`);
                            
                            // Check if this is our target workload - early exit optimization
                            if (this.targetWorkloadName && 
                                (productName === this.targetWorkloadName || 
                                 productName === `${this.targetWorkloadName}.Product`)) {
                                logger.browserInfo(`🎯 Target workload manifest found! Early exit enabled.`);
                                this.targetManifestFound = true;
                            }
                            
                        } catch (parseError) {
                            logger.browserDebug(`⚠️ Failed to parse manifest for ${objectId}: ${parseError.message}`);
                        }
                    }
                }
                
                // Clean up
                pendingRequests.delete(requestId);
                
            } catch (bodyError) {
                logger.browserDebug(`⚠️ Failed to get response body for ${requestInfo.objectId || 'unknown'}: ${bodyError.message}`);
                pendingRequests.delete(requestId);
            }
        });
    }

    /**
     * Navigate to Fabric and capture manifest data
     * @param {Object} client - CDP client
     * @param {string} workloadName - Workload name
     * @private
     */
    async _captureManifestData(client, workloadName) {
        const { Page, Runtime } = client;
        await Page.enable();
        await Runtime.enable();
        
        // Check browser health
        logger.browserDebug('🔍 Checking browser connection...');
        try {
            await Runtime.evaluate({ expression: 'navigator.userAgent' });
            logger.browserDebug('✅ Browser connection verified');
        } catch (error) {
            logger.browserError('❌ Browser connection failed:', error.message);
            throw new Error('Browser connection lost');
        }
        
        // Navigate to Fabric Workload Hub
        logger.browserInfo('🎯 Navigating to Fabric Workload Hub');
        logger.browserWarn('⚠️  Please ensure you are logged in to Microsoft Fabric in the browser');
        
        const fabricUrl = `${config.browser.fabricBaseUrl}workloadhub/my?experience=fabric-developer`;
        logger.browserInfo(`�� Using Fabric URL: ${fabricUrl}`);
        
        await Page.navigate({ 
            url: fabricUrl
        });
        
        // Wait for initial page load
        logger.browserInfo('⏳ Waiting for initial page load...');
        await this._waitForTimeout(10000); // Increased from 5s to 10s
        
        // Reload to capture network traffic
        logger.browserInfo('🔄 Reloading page to capture network traffic...');
        await Page.reload();
        
        // Add small delay after reload
        await this._waitForTimeout(2000);
        logger.browserDebug(`🐛 Debug: Initial network requests processing...`);
        
        // Wait for discover API
        logger.browserInfo(`⏳ Waiting for discover API response (max ${Math.round(config.manifest.discoverTimeout/1000)}s)...`);
        await this._waitForDiscoverData();
        
        // Check if we have discover data
        if (!this.capturedData.discover) {
            throw new Error('Failed to capture discover API data');
        }
        
        // Save discover data for debugging
        await this._saveDebugData();
        
        // Wait for additional requests (or until target manifest found)
        logger.browserInfo('⏳ Waiting for additional network requests...');
        let waitTime = 0;
        const checkInterval = 1000; // Check every second
        const maxWaitTime = config.manifest.networkWaitTime;
        
        while (waitTime < maxWaitTime && !this.targetManifestFound) {
            await this._waitForTimeout(checkInterval);
            waitTime += checkInterval;
            
            if (this.targetManifestFound) {
                logger.browserInfo(`⚡ Target manifest found - skipping remaining wait time`);
                break;
            }
        }
        
        if (!this.targetManifestFound) {
            logger.browserInfo(`⏰ Network wait time completed (${Math.round(maxWaitTime/1000)}s)`);
        }
        
        logger.browserInfo('✅ Page navigation and reload complete');
        logger.browserInfo(`�� Captured ${Object.keys(this.capturedData.manifests).length} manifest(s)`);
        
        // Log all discovered workloads
        if (this.capturedData.discover) {
            let workloadsList = [];
            if (Array.isArray(this.capturedData.discover)) {
                workloadsList = this.capturedData.discover;
            } else if (this.capturedData.discover.extensionInstances && Array.isArray(this.capturedData.discover.extensionInstances)) {
                workloadsList = this.capturedData.discover.extensionInstances;
            }
            
            if (workloadsList.length > 0) {
                logger.browserInfo(`\n�� Available workloads found in Fabric:`);
                workloadsList.forEach((workload, index) => {
                    const name = workload.extensionName || workload.name || 'Unknown';
                    const objectId = workload.objectId || workload.id || 'Unknown';
                    logger.browserInfo(`   ${index + 1}. ${name} (ObjectId: ${objectId})`);
                });
                logger.browserInfo('');
            }
        }
        
        // Check if we already have the target manifest - skip detail page if found
        if (this.targetManifestFound) {
            logger.browserInfo(`✅ Target manifest already captured - skipping detail page navigation`);
            logger.browserInfo(`📊 Final manifest count: ${Object.keys(this.capturedData.manifests).length}`);
            return;
        }
        
        // Navigate to specific workload detail page only if target not found
        logger.browserInfo(`🎯 Target not found in workload hub - navigating to detail page: ${workloadName}`);
        logger.browserWarn('⚠️  Please ensure you are logged in to Microsoft Fabric in the browser\n');
        
        const workloadUrl = `${config.browser.fabricBaseUrl}workloadhub/detail/${workloadName}.Product?experience=fabric-developer`;
        logger.browserInfo(`🌐 Using workload URL: ${workloadUrl}`);
        
        await Page.navigate({ 
            url: workloadUrl
        });
        
        // Wait for page load
        logger.browserInfo('⏳ Waiting for initial page load...');
        await this._waitForTimeout(5000);
        
        // Reload to capture network traffic
        logger.browserInfo('🔄 Reloading page to capture network traffic...');
        await Page.reload();
        
        // Wait for manifest calls with early exit check
        logger.browserInfo(`⏳ Waiting for manifest data (max ${Math.round(config.manifest.downloadTimeout/1000)}s)...`);
        let detailWaitTime = 0;
        const detailMaxWaitTime = config.manifest.downloadTimeout;
        const detailCheckInterval = 1000;
        
        while (detailWaitTime < detailMaxWaitTime && !this.targetManifestFound) {
            await this._waitForTimeout(detailCheckInterval);
            detailWaitTime += detailCheckInterval;
            
            if (this.targetManifestFound) {
                logger.browserInfo(`⚡ Target manifest found on detail page - early exit`);
                break;
            }
        }
        
        logger.browserInfo('✅ Detail page processing complete');
        logger.browserInfo(`📊 Final manifest count: ${Object.keys(this.capturedData.manifests).length}`);
    }

    /**
     * Extract manifest for specific workload
     * @param {string} workloadName - Workload name
     * @returns {Object|null} Manifest data
     * @private
     */
    _extractManifest(workloadName) {
        logger.browserInfo(`🔍 Looking for manifest matching workload: ${workloadName}`);
        
        const manifestKeys = Object.keys(this.capturedData.manifests);
        logger.browserInfo(`📦 Found ${manifestKeys.length} captured manifest(s): ${manifestKeys.join(', ')}`);
        
        // Look for exact workload name match first
        if (this.capturedData.manifests[workloadName]) {
            logger.browserInfo(`✅ Found exact match for ${workloadName}`);
            return this.capturedData.manifests[workloadName];
        }
        
        // Look for any manifest that starts with workloadName followed by a dot
        const wildcardPattern = `${workloadName}.`;
        const wildcardMatch = manifestKeys.find(key => key.startsWith(wildcardPattern));
        if (wildcardMatch) {
            logger.browserInfo(`✅ Found wildcard pattern match for ${wildcardMatch}`);
            return this.capturedData.manifests[wildcardMatch];
        }
        
        // No match found - fail
        logger.browserError(`❌ No match found for workload: ${workloadName}`);
        logger.browserError(`   Tried patterns: ${workloadName}, ${wildcardPattern}*`);
        logger.browserError(`   Available manifests: ${manifestKeys.join(', ')}`);
        return null;
    }

    /**
     * Wait for discover data to be captured
     * @private
     */
    async _waitForDiscoverData() {
        return new Promise((resolve, reject) => {
            // Set up timeout - use configurable timeout
            const timeout = setTimeout(async () => {
                // Clean up waiter before rejecting
                if (this.eventWaiters.discoverReceived) {
                    delete this.eventWaiters.discoverReceived;
                }
                
                // Create timeout error
                const timeoutError = new Error('Timeout waiting for discover API response');
                timeoutError.code = 'TIMEOUT';
                reject(timeoutError);
            }, config.manifest.discoverTimeout);
            
            // Set up waiter
            this.eventWaiters.discoverReceived = {
                resolve: (data) => {
                    clearTimeout(timeout);
                    delete this.eventWaiters.discoverReceived;
                    resolve(data);
                },
                reject: (error) => {
                    clearTimeout(timeout);
                    delete this.eventWaiters.discoverReceived;
                    reject(error);
                }
            };
            
            // Check if we already have data
            if (this.capturedData.discover) {
                clearTimeout(timeout);
                delete this.eventWaiters.discoverReceived;
                resolve(this.capturedData.discover);
            }
        });
    }

    /**
     * Save manifest to file
     * @param {string} workloadName - Workload name
     * @param {Object} manifest - Manifest data
     * @param {string} outputDir - Output directory
     * @private
     */
    async _saveManifest(workloadName, manifest, outputDir) {
        if (!outputDir) {
            return; // Skip saving if no output directory provided
        }
        
        const manifestPath = path.join(outputDir, `${workloadName}_Manifest.json`);
        await fs.writeFile(manifestPath, JSON.stringify(manifest, null, 2));
        logger.browserInfo(`💾 Manifest saved to: ${manifestPath}`);
    }

    /**
     * Save debug data
     * @private
     */
    async _saveDebugData() {
        // Only save debug file if debug mode is enabled
        if (!config.debug.enabled) {
            logger.browserDebug('🐛 Debug mode disabled - skipping debug file creation');
            return;
        }
        
        try {
            const tempDir = path.join(ValidationContext._getProjectDirectory(), 'Results', '_temp');
            await fs.mkdir(tempDir, { recursive: true });
            
            const debugPath = path.join(tempDir, 'discover_debug.json');
            await fs.writeFile(debugPath, JSON.stringify(this.capturedData.discover, null, 2));
            logger.browserDebug(`🐛 Debug: Saved discover data to Results/_temp/discover_debug.json`);
        } catch (error) {
            logger.browserWarn('⚠️ Failed to save debug data:', error.message);
        }
    }

    /**
     * Extract extension information for a specific workload from discover data
     * @param {string} workloadName - Workload name to find
     * @returns {Object|null} Extension information
     */
    getExtensionInformation(workloadName) {
        if (!this.capturedData.discover) {
            logger.browserWarn('⚠️ No discover data available for extension information extraction');
            return null;
        }

        let extensionInstances = [];
        
        // Handle different discover data structures
        if (Array.isArray(this.capturedData.discover)) {
            extensionInstances = this.capturedData.discover;
        } else if (this.capturedData.discover.extensionInstances && Array.isArray(this.capturedData.discover.extensionInstances)) {
            extensionInstances = this.capturedData.discover.extensionInstances;
        }

        // Find matching extension by extensionName
        const matchingExtension = extensionInstances.find(ext => 
            ext.extensionName === workloadName || 
            ext.extensionName === `${workloadName}.Product`
        );

        if (matchingExtension) {
            logger.browserInfo(`✅ Found extension information for ${workloadName}`);
            return {
                extensionName: matchingExtension.extensionName,
                publisherTenantId: matchingExtension.publisherTenantId,
                objectId: matchingExtension.objectId,
                audience: matchingExtension.audience,
                stage: matchingExtension.stage,
                version: matchingExtension.version,
                enablement: matchingExtension.enablement,
                isDevInstance: matchingExtension.isDevInstance,
                webAppURL: matchingExtension.settings?.webAppURL,
                hostingType: matchingExtension.settings?.hostingType,
                aadAppConfigs: matchingExtension.settings?.aadAppConfigs,
                aadFEAppConfigs: matchingExtension.settings?.aadFEAppConfigs,
                capacityObjectIds: matchingExtension.capacityObjectIds,
                folderObjectIds: matchingExtension.folderObjectIds,
                availableForEntireTenant: matchingExtension.availableForEntireTenant,
                tenantActivationState: matchingExtension.tenantActivationState,
                isSystemManaged: matchingExtension.isSystemManaged
            };
        } else {
            logger.browserWarn(`⚠️ No extension information found for workload: ${workloadName}`);
            return null;
        }
    }

    /**
     * Add extension information to metadata file
     * @param {string} workloadName - Workload name
     * @param {string} metadataFilePath - Path to metadata file
     */
    async addExtensionInformationToMetadata(workloadName, metadataFilePath) {
        try {
            // Get extension information
            const extensionInfo = this.getExtensionInformation(workloadName);
            
            if (!extensionInfo) {
                logger.browserWarn(`⚠️ Cannot add extension information - not found for ${workloadName}`);
                return;
            }

            // Read existing metadata file
            let metadata = {};
            try {
                const metadataContent = await fs.readFile(metadataFilePath, 'utf8');
                metadata = JSON.parse(metadataContent);
                logger.browserInfo(`📖 Read existing metadata from ${metadataFilePath}`);
            } catch (readError) {
                logger.browserWarn(`⚠️ Could not read existing metadata (${readError.message}) - creating new metadata structure`);
            }

            // Add extension information to metadata
            metadata.extensionInformation = extensionInfo;

            // Save updated metadata
            await fs.writeFile(metadataFilePath, JSON.stringify(metadata, null, 2));
            logger.browserInfo(`✅ Added extension information to metadata: ${metadataFilePath}`);
            logger.browserInfo(`   Extension: ${extensionInfo.extensionName}`);
            logger.browserInfo(`   ObjectId: ${extensionInfo.objectId}`);
            logger.browserInfo(`   Stage: ${extensionInfo.stage}`);
            logger.browserInfo(`   Version: ${extensionInfo.version}`);

        } catch (error) {
            logger.browserError(`❌ Failed to add extension information to metadata: ${error.message}`);
            throw error;
        }
    }

    /**
     * Extract ObjectId from manifest URL
     * @param {string} url - Manifest URL
     * @returns {string|null} ObjectId
     * @private
     */
    _extractObjectIdFromUrl(url) {
        const match = url.match(/\/manifests\/([^\/]+)/);
        return match ? match[1] : null;
    }

    /**
     * Wait for specified timeout
     * @param {number} ms - Milliseconds to wait
     * @private
     */
    async _waitForTimeout(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }
}

module.exports = ManifestDownloader;
