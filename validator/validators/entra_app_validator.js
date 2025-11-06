/**
 * Entra App Validator Module
 * ===========================
 * 
 * Extensible validator for Microsoft Entra (Azure AD) application validations.
 * Supports multiple validation types through a generic, extensible architecture.
 * 
 * Purpose:
 * --------
 * Provides comprehensive Entra application validation capabilities:
 * - Application verification status (verified publisher)
 * - Application existence and accessibility
 * - OAuth2 scope configuration and validation
 * - .default scope inclusion checks
 * - Publisher name validation
 * - Multi-tenant configuration validation
 * - Custom validation methods (extensible)
 * 
 * Architecture:
 * ------------
 * Generic orchestrator delegates to specific validation methods based on validationType:
 * 1. Extract and validate application ID from manifest
 * 2. Fetch application details from Microsoft Graph (cached)
 * 3. Delegate to specific validation method
 * 4. Return comprehensive validation results
 * 
 * Validation Types:
 * ----------------
 * - **app_verified**: Check if Entra app has verified publisher status
 * - **app_exists**: Basic application existence and OAuth2 scope validation
 * - **default_scope_includes**: Validate .default scope includes specific scopes
 * - **publisher_name**: Validate publisher name matches expected value
 * - **multi_tenant**: Check multi-tenant configuration compliance
 * - **oauth2_scopes**: Comprehensive OAuth2 scope validation
 * - **redirect_uri**: Validate redirect URI is reachable and contains only close page script
 * 
 * Configuration Structure:
 * -----------------------
 * ```json
 * {
 *   "field": "product.aadAppId",
 *   "validationType": "app_verified",
 *   "validationParams": {
 *     "requiredScopes": ["user.read", "openid"],
 *     "expectedPublisher": "Contoso",
 *     "requireMultiTenant": true,
 *     "minScopeCount": 2
 *   }
 * }
 * ```
 * 
 * Microsoft Graph API Requirements:
 * --------------------------------
 * This validator requires Microsoft Graph API access:
 * - **Authentication**: Uses Azure CLI credentials or AZURE_ACCESS_TOKEN env var
 * - **Required Permissions**: Application.Read.All (delegated or application)
 * - **Endpoint**: https://graph.microsoft.com/v1.0/applications
 * - **Fields Retrieved**: id, appId, displayName, signInAudience, api, verifiedPublisher, publisherDomain
 * 
 * Extensibility:
 * -------------
 * New validation methods can be easily added:
 * 1. Add new validationType case in performValidation()
 * 2. Implement new validateXxx() method following the pattern
 * 3. Return result object with status, findings, evidence, actionsRequired
 * 
 * Common Use Cases:
 * ----------------
 * - Validate workload AAD app registration and verification
 * - Check OAuth2 scope configuration and compliance
 * - Verify publisher identity and verification status
 * - Audit multi-tenant setup and permissions
 * - Validate app ID format and Microsoft Graph accessibility
 * - Custom business rule validation for Entra apps
 * 
 * Error Handling:
 * --------------
 * Comprehensive error handling for:
 * - Missing or invalid application ID in manifest
 * - Application not found (404) or access denied (403)
 * - Authentication failures and token issues
 * - Network/API errors and timeouts
 * - Invalid validation configuration
 * - Unsupported validation types
 * 
 * @module validator/validators/entra_app_validator
 * @extends BaseValidator
 */

const BaseValidator = require('./base_validator');
const TestStatus = require('./test_status');
const https = require('https');
const { exec } = require('child_process');
const { promisify } = require('util');
const AzureCliUtils = require('../utils/azure_cli_utils');
const execAsync = promisify(exec);

/**
 * EntraAppValidator
 * =================
 * 
 * Validates Entra (Azure AD) application registration and OAuth2 scopes.
 * Uses Microsoft Graph API to retrieve application details.
 * 
 * Key Features:
 * - Direct manifest extraction (no validator dependencies)
 * - Microsoft Graph API integration
 * - OAuth2 scope validation
 * - Multi-tenant configuration checks
 * - Detailed scope analysis with recommendations
 * 
 * @class EntraAppValidator
 * @extends BaseValidator
 */
class EntraAppValidator extends BaseValidator {
    /**
     * Create an Entra app validator
     * @param {Object} logger - Logger instance (optional)
     * @param {Object} config - Validator configuration
     */
    constructor(logger = null, config = {}) {
        super('ENTRA_APP', config);
        this.logger = logger || require('../utils/logger');
        this.accessToken = null;
        this.cachedAppDetails = new Map(); // Cache app details to avoid multiple API calls
        
        // Try to load the appropriate config file for fabricTenantId
        let systemConfig = null;
        try {
            // Try internal config first (for internal validator)
            systemConfig = require('../../validator-internal/config_internal');
        } catch (error) {
            try {
                // Fallback to public config
                systemConfig = require('../config');
            } catch (error2) {
                this.logger.debug('[EntraAppValidator] No system config found, using defaults');
            }
        }
        
        // Initialize Azure CLI utilities for multi-tenant support
        this.azUtils = new AzureCliUtils(this.logger, {
            cacheTokens: true,
            autoSwitchAccounts: true,
            timeout: 30000,
            // Pass the system config which includes fabricTenantId
            ...(systemConfig ? { 
                fabricTenantId: systemConfig.validation?.fabricTenantId,
                validation: systemConfig.validation 
            } : {}),
            // Override with any config passed to constructor
            ...config
        });
    }

    /**
     * Perform Entra App Validation
     * ============================
     * 
     * Generic validation orchestrator that delegates to specific validation methods.
     * Supports multiple validation types through config.validationType parameter.
     * 
     * Validation Types:
     * - 'app_verified': Check if Entra app is verified
     * - 'app_exists': Check if app exists and basic validation  
     * - 'default_scope_includes': Validate .default scope includes specific scopes
     * - 'publisher_name': Validate publisher name matches expected value
     * - 'multi_tenant': Check multi-tenant configuration
     * - 'oauth2_scopes': Validate OAuth2 scope configuration
     * - 'redirect_uri': Validate redirect URI is reachable and contains only close page script
     * 
     * Configuration Parameters:
     * ------------------------
     * @param {string} config.field - Manifest field path to app ID (required)
     * @param {string} config.validationType - Type of validation to perform (required)
     * @param {Object} config.validationParams - Parameters specific to validation type (optional)
     * 
     * @param {ValidatorContext} context - Validation context with manifest
     * @param {Object} config - Method configuration from test case
     * @returns {Promise<Object>} - Validation result object
     */
    async performValidation(context, config) {
        const manifest = await context.getManifest();
        
        const result = {
            status: TestStatus.PENDING,
            findings: [],
            evidence: {},
            actionsRequired: [],
            extractedValue: null
        };

        try {
            // Extract and validate application ID first (common for all validation types)
            const appId = await this.extractAndValidateAppId(manifest, config, result);
            if (!appId) {
                return result; // Error already set in result
            }

            // Get application details from Microsoft Graph (current tenant focus)
            const appDetails = await this.getCachedApplicationDetails(appId, manifest);
            if (!appDetails) {
                // Extract publisher tenant info for context
                const publisherTenantId = manifest?.extensionInformation?.publisherTenantId || 
                                        manifest?.publishingTenant;
                
                result.status = TestStatus.FAIL;
                result.findings = [`Application ${appId} not found in current Microsoft tenant`];
                result.evidence = { 
                    appId: appId, 
                    found: false,
                    searchStrategy: 'current tenant lookup',
                    publisherTenant: publisherTenantId || 'unknown'
                };
                result.actionsRequired = [
                    'Verify the application ID is correct',
                    'Check if the application exists as a service principal (consented multi-tenant app)',
                    'Confirm the application is registered in the current tenant',
                    publisherTenantId ? `Note: App appears to be registered in publisher tenant: ${publisherTenantId}` : 'Check app registration tenant',
                    'For workload validation, consider running validation in the publisher tenant context'
                ];
                return result;
            }

            // Delegate to specific validation method based on validationType
            const validationType = config?.validationType || 'app_exists';
            
            switch (validationType) {
                case 'app_verified':
                    return await this.validateAppVerified(appId, appDetails, config, result);
                    
                case 'app_exists':
                    return await this.validateAppExists(appId, appDetails, config, result);
                    
                case 'default_scope_includes':
                    return await this.validateDefaultScopeIncludes(appId, appDetails, config, result);
                    
                case 'publisher_name':
                    return await this.validatePublisherName(appId, appDetails, config, result);
                    
                case 'multi_tenant':
                    return await this.validateMultiTenant(appId, appDetails, config, result);
                    
                case 'oauth2_scopes':
                    return await this.validateOAuth2Scopes(appId, appDetails, config, result);
                    
                case 'redirect_uri':
                    return await this.validateRedirectUri(appId, appDetails, config, result, manifest);
                    
                default:
                    result.status = TestStatus.FAIL;
                    result.findings = [`Unknown validation type: ${validationType}`];
                    result.actionsRequired = ['Use a supported validation type: app_verified, app_exists, default_scope_includes, publisher_name, multi_tenant, oauth2_scopes, redirect_uri'];
                    return result;
            }

        } catch (error) {
            result.status = TestStatus.FAIL;
            result.findings = [`Entra app validation error: ${error.message}`];
            result.evidence = { error: error.message, stack: error.stack };
            result.actionsRequired = ['Review Entra app validation configuration and ensure Microsoft Graph API access'];
            return result;
        }
    }

    /**
     * Extract and validate application ID from manifest/metadata
     * @param {Object} manifest - Workload manifest/metadata
     * @param {Object} config - Validation configuration  
     * @param {Object} result - Result object to populate on error
     * @returns {Promise<string|null>} - Application ID or null if invalid
     */
    async extractAndValidateAppId(manifest, config, result) {
        let appId = null;
        let extractionSource = 'unknown';
        
        // Strategy 1: Try extensionInformation.aadAppConfigs[0].appId (backend app)
        if (manifest?.extensionInformation?.aadAppConfigs && 
            Array.isArray(manifest.extensionInformation.aadAppConfigs) && 
            manifest.extensionInformation.aadAppConfigs.length > 0) {
            appId = manifest.extensionInformation.aadAppConfigs[0].appId;
            extractionSource = 'extensionInformation.aadAppConfigs[0].appId';
        }
        
        // Strategy 2: Try extensionInformation.aadFEAppConfigs[0].appId (frontend app)
        if (!appId && manifest?.extensionInformation?.aadFEAppConfigs && 
            Array.isArray(manifest.extensionInformation.aadFEAppConfigs) && 
            manifest.extensionInformation.aadFEAppConfigs.length > 0) {
            appId = manifest.extensionInformation.aadFEAppConfigs[0].appId;
            extractionSource = 'extensionInformation.aadFEAppConfigs[0].appId';
        }

        if (!appId) {
            result.status = TestStatus.FAIL;
            result.findings = ['No Entra application ID found in manifest/metadata'];
            result.evidence = { 
                error: 'Could not extract application ID',
                searchedPaths: [
                    'extensionInformation.aadAppConfigs[0].appId',
                    'extensionInformation.aadFEAppConfigs[0].appId'
                ]
            };
            result.actionsRequired = [
                'Ensure application ID is available in extensionInformation.aadAppConfigs[0].appId',
                'Or provide frontend app ID in extensionInformation.aadFEAppConfigs[0].appId'
            ];
            return null;
        }
        
        // Log extraction success for debugging
        const logger = require('../utils/logger');
        logger.debug(`[EntraAppValidator] Extracted app ID from: ${extractionSource} = ${appId}`);

        // Validate GUID format
        const guidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        if (!guidRegex.test(appId)) {
            result.status = TestStatus.FAIL;
            result.findings = [`Invalid application ID format: ${appId}`];
            result.evidence = { invalidAppId: appId };
            result.actionsRequired = ['Ensure application ID is a valid GUID format (xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx)'];
            return null;
        }

        result.extractedValue = appId;
        return appId;
    }

    /**
     * Get cached application details with cross-tenant support
     * @param {string} appId - Application ID
     * @param {Object} manifest - Manifest/metadata containing tenant information
     * @returns {Promise<Object|null>} - Application details or null
     */
    async getCachedApplicationDetails(appId, manifest = null) {
        // Check cache first
        if (this.cachedAppDetails.has(appId)) {
            this.logger.debug(`[EntraAppValidator] Using cached app details for ${appId}`);
            return this.cachedAppDetails.get(appId);
        }

        try {
            this.logger.debug(`[EntraAppValidator] Fetching app details for ${appId} in current tenant...`);
            
            // Extract publisher tenant information for potential cross-tenant access
            const publisherTenantId = manifest?.extensionInformation?.publisherTenantId || 
                                    manifest?.publishingTenant;
            
            // Get access token (will use current tenant by default)
            const token = await this.getAccessToken();
            if (!token) {
                this.logger.debug(`[EntraAppValidator] No access token available`);
                return null;
            }

            // Strategy 1: Check for service principal (consented multi-tenant app in current tenant)
            try {
                const servicePrincipal = await this.getServicePrincipalByAppId(appId, token);
                
                if (servicePrincipal) {
                    this.logger.debug(`[EntraAppValidator] Found service principal for ${appId} in current tenant`);
                    
                    // Convert service principal to application-like structure for validation
                    const appDetails = this.convertServicePrincipalToAppDetails(servicePrincipal);
                    appDetails.source = 'servicePrincipal';
                    appDetails.tenantContext = 'current';
                    
                    this.cachedAppDetails.set(appId, appDetails);
                    return appDetails;
                }
            } catch (spError) {
                this.logger.debug(`[EntraAppValidator] Service principal lookup failed: ${spError.message}`);
            }

            // Strategy 2: Check if app exists in current tenant (direct application lookup)
            try {
                const appDetails = await this.getApplicationDetails(appId, token);
                
                if (appDetails) {
                    this.logger.debug(`[EntraAppValidator] Found application registration for ${appId} in current tenant`);
                    appDetails.source = 'applicationRegistration';
                    appDetails.tenantContext = 'current';
                    
                    this.cachedAppDetails.set(appId, appDetails);
                    return appDetails;
                }
            } catch (appError) {
                this.logger.debug(`[EntraAppValidator] Application lookup failed: ${appError.message}`);
            }

            // Strategy 3: Try cross-tenant lookup if we have publisher tenant info
            if (publisherTenantId) {
                this.logger.debug(`[EntraAppValidator] Attempting cross-tenant lookup for ${appId} in publisher tenant ${publisherTenantId}`);
                
                try {
                    const crossTenantApp = await this.getCrossTenantAppDetails(appId, publisherTenantId, token);
                    
                    if (crossTenantApp) {
                        this.logger.debug(`[EntraAppValidator] Successfully retrieved cross-tenant app details`);
                        crossTenantApp.tenantContext = 'crossTenant';
                        
                        this.cachedAppDetails.set(appId, crossTenantApp);
                        return crossTenantApp;
                    }
                } catch (crossTenantError) {
                    this.logger.debug(`[EntraAppValidator] Cross-tenant lookup failed: ${crossTenantError.message}`);
                }
            }

            this.logger.debug(`[EntraAppValidator] Application ${appId} not found in current tenant or cross-tenant lookup failed`);
            
            // Cache the null result to avoid repeated failed lookups
            this.cachedAppDetails.set(appId, null);
            return null;

        } catch (error) {
            this.logger.debug(`[EntraAppValidator] Failed to fetch app details for ${appId}: ${error.message}`);
            this.cachedAppDetails.set(appId, null);
            return null;
        }
    }

    /**
     * Get multi-tenant application details using service principal endpoint
     * This works for multi-tenant apps even when not in the current tenant
     * @param {string} appId - Application ID (client ID)
     * @param {string} accessToken - Microsoft Graph access token
     * @param {Object} manifest - Manifest/metadata for tenant information
     * @returns {Promise<Object|null>} - Application details or null
     */
    async getMultiTenantApplicationDetails(appId, accessToken, manifest = null) {
        const logger = require('../utils/logger');
        
        try {
            // Strategy 1: Try to find service principal for the multi-tenant app
            // Service principals exist for multi-tenant apps that have been consented to
            const servicePrincipal = await this.getServicePrincipalByAppId(appId, accessToken);
            
            if (servicePrincipal) {
                logger.debug(`[EntraAppValidator] Found service principal for multi-tenant app ${appId}`);
                
                // Convert service principal data to application-like format
                return this.convertServicePrincipalToAppDetails(servicePrincipal);
            }
            
            // Strategy 2: Use Microsoft Graph Discovery endpoint for well-known multi-tenant apps
            const discoveredApp = await this.discoverMultiTenantApp(appId, accessToken);
            
            if (discoveredApp) {
                logger.debug(`[EntraAppValidator] Discovered multi-tenant app details for ${appId}`);
                return discoveredApp;
            }
            
            // Strategy 3: If we have publisher tenant ID, try tenant-specific lookup
            const publisherTenantId = manifest?.extensionInformation?.publisherTenantId || 
                                    manifest?.publishingTenant;
            
            if (publisherTenantId) {
                logger.debug(`[EntraAppValidator] Attempting cross-tenant lookup in publisher tenant ${publisherTenantId}`);
                const crossTenantApp = await this.getCrossTenantAppDetails(appId, publisherTenantId, accessToken);
                
                if (crossTenantApp) {
                    logger.debug(`[EntraAppValidator] Successfully retrieved app details from publisher tenant`);
                    return crossTenantApp;
                }
            }
            
            logger.debug(`[EntraAppValidator] Multi-tenant app discovery failed for ${appId}`);
            return null;
            
        } catch (error) {
            logger.warn(`[EntraAppValidator] Multi-tenant app discovery error: ${error.message}`);
            return null;
        }
    }

    /**
     * Get service principal by app ID (for multi-tenant apps)
     * @param {string} appId - Application ID
     * @param {string} accessToken - Access token
     * @returns {Promise<Object|null>} - Service principal or null
     */
    async getServicePrincipalByAppId(appId, accessToken) {
        return new Promise((resolve, reject) => {
            const selectFields = [
                'id', 'appId', 'displayName', 'signInAudience', 'oauth2PermissionScopes',
                'verifiedPublisher', 'publisherName', 'appOwnerOrganizationId'
            ].join(',');
            
            const url = `https://graph.microsoft.com/v1.0/servicePrincipals?$filter=appId eq '${appId}'&$select=${selectFields}`;
            
            const options = {
                method: 'GET',
                headers: {
                    'Authorization': `Bearer ${accessToken}`,
                    'Content-Type': 'application/json'
                }
            };

            const req = https.request(url, options, (res) => {
                let data = '';
                res.on('data', (chunk) => { data += chunk; });
                res.on('end', () => {
                    try {
                        const response = JSON.parse(data);
                        if (res.statusCode === 200 && response.value && response.value.length > 0) {
                            resolve(response.value[0]);
                        } else {
                            resolve(null);
                        }
                    } catch (error) {
                        resolve(null);
                    }
                });
            });

            req.on('error', () => resolve(null));
            req.end();
        });
    }

    /**
     * Convert service principal data to application details format
     * @param {Object} servicePrincipal - Service principal object
     * @returns {Object} - Application-like details object
     */
    convertServicePrincipalToAppDetails(servicePrincipal) {
        return {
            id: servicePrincipal.id,
            appId: servicePrincipal.appId,
            displayName: servicePrincipal.displayName,
            signInAudience: servicePrincipal.signInAudience || 'AzureADMultipleOrgs', // Assume multi-tenant
            publisherDomain: servicePrincipal.publisherName,
            verifiedPublisher: servicePrincipal.verifiedPublisher,
            api: {
                oauth2PermissionScopes: servicePrincipal.oauth2PermissionScopes || []
            },
            // Add metadata to indicate this came from service principal
            _source: 'servicePrincipal',
            appOwnerOrganizationId: servicePrincipal.appOwnerOrganizationId
        };
    }

    /**
     * Discover multi-tenant app using Graph Discovery endpoints
     * @param {string} appId - Application ID
     * @param {string} accessToken - Access token
     * @returns {Promise<Object|null>} - Discovered app details or null
     */
    async discoverMultiTenantApp(appId, accessToken) {
        // This method can be extended with additional discovery strategies
        // For now, return null as discovery endpoints are limited
        return null;
    }

    /**
     * Get application details from publisher tenant (cross-tenant)
     * Note: This requires special permissions and is limited
     * @param {string} appId - Application ID
     * @param {string} publisherTenantId - Publisher tenant ID
     * @param {string} accessToken - Access token
     * @returns {Promise<Object|null>} - App details or null
     */
    async getCrossTenantAppDetails(appId, publisherTenantId, accessToken) {
        const logger = require('../utils/logger');
        
        try {
            // Strategy 1: Use Microsoft Graph public directory endpoints
            // These work for multi-tenant apps even from other tenants
            logger.debug(`[EntraAppValidator] Attempting cross-tenant lookup for ${appId} in tenant ${publisherTenantId}`);
            
            // Try to get app details using the publisher tenant context
            const crossTenantApp = await this.getPublicApplicationDetails(appId, publisherTenantId, accessToken);
            
            if (crossTenantApp) {
                logger.debug(`[EntraAppValidator] Successfully retrieved cross-tenant app details`);
                crossTenantApp.source = 'crossTenant';
                crossTenantApp.publisherTenant = publisherTenantId;
                return crossTenantApp;
            }
            
            // Strategy 2: Try to get basic app info from Microsoft Graph public endpoints
            const publicAppInfo = await this.getPublicAppInfo(appId, accessToken);
            
            if (publicAppInfo) {
                logger.debug(`[EntraAppValidator] Retrieved public app information`);
                publicAppInfo.source = 'publicEndpoint';
                publicAppInfo.publisherTenant = publisherTenantId;
                return publicAppInfo;
            }
            
            logger.debug(`[EntraAppValidator] Cross-tenant lookup failed for ${appId}`);
            return null;
            
        } catch (error) {
            logger.debug(`[EntraAppValidator] Cross-tenant lookup error: ${error.message}`);
            return null;
        }
    }

    /**
     * Get public application details using Microsoft Graph public endpoints
     * @param {string} appId - Application ID
     * @param {string} publisherTenantId - Publisher tenant ID
     * @param {string} accessToken - Access token
     * @returns {Promise<Object|null>} - Application details or null
     */
    async getPublicApplicationDetails(appId, publisherTenantId, accessToken) {
        const https = require('https');
        
        return new Promise((resolve, reject) => {
            // Use tenant-specific endpoint for cross-tenant app lookup
            const url = `https://graph.microsoft.com/v1.0/directoryObjects/${appId}`;
            
            const options = {
                method: 'GET',
                headers: {
                    'Authorization': `Bearer ${accessToken}`,
                    'Content-Type': 'application/json'
                }
            };

            const req = https.request(url, options, (res) => {
                let data = '';
                res.on('data', (chunk) => { data += chunk; });
                res.on('end', () => {
                    try {
                        const response = JSON.parse(data);
                        if (res.statusCode === 200 && response['@odata.type'] === '#microsoft.graph.application') {
                            // Convert to our expected format
                            const appDetails = {
                                id: response.id,
                                appId: response.appId,
                                displayName: response.displayName,
                                publisherDomain: response.publisherDomain,
                                signInAudience: response.signInAudience,
                                verifiedPublisher: response.verifiedPublisher,
                                publisherName: response.verifiedPublisher?.displayName,
                                isMultiTenant: response.signInAudience === 'AzureADMultipleOrgs',
                                oauth2PermissionScopes: response.api?.oauth2PermissionScopes || [],
                                scopeCount: (response.api?.oauth2PermissionScopes || []).length
                            };
                            resolve(appDetails);
                        } else {
                            resolve(null);
                        }
                    } catch (error) {
                        resolve(null);
                    }
                });
            });

            req.on('error', () => resolve(null));
            req.end();
        });
    }

    /**
     * Get basic app info from Microsoft Graph public endpoints
     * @param {string} appId - Application ID
     * @param {string} accessToken - Access token
     * @returns {Promise<Object|null>} - Basic app info or null
     */
    async getPublicAppInfo(appId, accessToken) {
        const https = require('https');
        
        return new Promise((resolve, reject) => {
            // Try applications endpoint with minimal info
            const url = `https://graph.microsoft.com/v1.0/applications?$filter=appId eq '${appId}'&$select=id,appId,displayName,publisherDomain,signInAudience,verifiedPublisher`;
            
            const options = {
                method: 'GET',
                headers: {
                    'Authorization': `Bearer ${accessToken}`,
                    'Content-Type': 'application/json'
                }
            };

            const req = https.request(url, options, (res) => {
                let data = '';
                res.on('data', (chunk) => { data += chunk; });
                res.on('end', () => {
                    try {
                        const response = JSON.parse(data);
                        if (res.statusCode === 200 && response.value && response.value.length > 0) {
                            const app = response.value[0];
                            const appDetails = {
                                id: app.id,
                                appId: app.appId,
                                displayName: app.displayName,
                                publisherDomain: app.publisherDomain,
                                signInAudience: app.signInAudience,
                                verifiedPublisher: app.verifiedPublisher,
                                publisherName: app.verifiedPublisher?.displayName,
                                isMultiTenant: app.signInAudience === 'AzureADMultipleOrgs',
                                oauth2PermissionScopes: [], // Not available in this endpoint
                                scopeCount: 0
                            };
                            resolve(appDetails);
                        } else {
                            resolve(null);
                        }
                    } catch (error) {
                        resolve(null);
                    }
                });
            });

            req.on('error', () => resolve(null));
            req.end();
        });
    }

    // ==================== VALIDATION METHODS ====================

    /**
     * Validate if Entra app is verified
     * Checks the verification status of the application
     */
    async validateAppVerified(appId, appDetails, config, result) {
        const isVerified = appDetails.verifiedPublisher?.verifiedPublisherId != null;
        const publisherName = appDetails.verifiedPublisher?.displayName || 'Unknown';
        
        result.evidence = {
            appId: appId,
            displayName: appDetails.displayName,
            isVerified: isVerified,
            verifiedPublisher: appDetails.verifiedPublisher || null
        };

        if (isVerified) {
            result.status = TestStatus.PASS;
            result.findings = [
                `Application "${appDetails.displayName}" is verified`,
                `Verified publisher: ${publisherName}`
            ];
        } else {
            result.status = TestStatus.FAIL;
            result.findings = [
                `Application "${appDetails.displayName}" is not verified`,
                'Application lacks verified publisher status'
            ];
            result.actionsRequired = [
                'Submit application for publisher verification in Partner Center',
                'Complete the publisher verification process',
                'Ensure all verification requirements are met'
            ];
        }

        return result;
    }

    /**
     * Validate if app exists and basic validation (legacy method)
     */
    async validateAppExists(appId, appDetails, config, result) {
        // This is the original validation logic for backward compatibility
        const displayName = appDetails.displayName || 'Unknown';
        const oauth2Scopes = appDetails.api?.oauth2PermissionScopes || [];
        const isMultiTenant = appDetails.signInAudience !== 'AzureADMyOrg';
        
        // Build default scope
        const defaultScope = `api://${appId}/.default`;

        // Check for required scopes if specified
        const scopeValues = oauth2Scopes.map(s => s.value);
        let missingScopes = [];
        if (config?.requiredScopes && Array.isArray(config.requiredScopes)) {
            missingScopes = config.requiredScopes.filter(required => 
                !scopeValues.includes(required)
            );
        }

        // Populate evidence
        result.evidence = {
            appId: appId,
            displayName: displayName,
            signInAudience: appDetails.signInAudience,
            isMultiTenant: isMultiTenant,
            oauth2Scopes: oauth2Scopes.map(s => ({
                id: s.id,
                value: s.value,
                adminConsentDisplayName: s.adminConsentDisplayName,
                adminConsentDescription: s.adminConsentDescription,
                isEnabled: s.isEnabled,
                type: s.type
            })),
            defaultScope: defaultScope,
            scopeCount: oauth2Scopes.length
        };

        // Determine status and findings
        if (missingScopes.length > 0) {
            result.status = TestStatus.FAIL;
            result.findings = [
                `Application found but missing required scopes: ${missingScopes.join(', ')}`,
                `Found ${oauth2Scopes.length} OAuth2 scopes: ${scopeValues.join(', ')}`
            ];
            result.actionsRequired = [
                `Add missing scopes to application: ${missingScopes.join(', ')}`,
                'Update application API permissions in Azure Portal'
            ];
        } else if (oauth2Scopes.length === 0) {
            result.status = TestStatus.WARNING;
            result.findings = [
                `Application "${displayName}" found but has no OAuth2 scopes defined`,
                'No .default scope will be available for authentication'
            ];
            result.actionsRequired = [
                'Add OAuth2 permission scopes to the application',
                'Define delegated permissions in the API section of app registration'
            ];
        } else {
            result.status = TestStatus.PASS;
            result.findings = [
                `Application "${displayName}" found with ${oauth2Scopes.length} OAuth2 scope(s)`,
                `Default scope available: ${defaultScope}`,
                `Scopes: ${scopeValues.join(', ')}`
            ];
            
            if (config?.checkMultiTenant && !isMultiTenant) {
                result.status = TestStatus.WARNING;
                result.findings.push('⚠️ Application is not configured for multi-tenant access');
                result.actionsRequired.push('Consider enabling multi-tenant support if workload should be available to all tenants');
            }
        }

        return result;
    }

    /**
     * Validate if .default scope includes specific scopes
     */
    async validateDefaultScopeIncludes(appId, appDetails, config, result) {
        const requiredScopes = config?.validationParams?.requiredScopes || [];
        const oauth2Scopes = appDetails.api?.oauth2PermissionScopes || [];
        const enabledScopes = oauth2Scopes.filter(s => s.isEnabled).map(s => s.value);
        
        const missingFromDefault = requiredScopes.filter(scope => !enabledScopes.includes(scope));
        
        result.evidence = {
            appId: appId,
            displayName: appDetails.displayName,
            defaultScope: `api://${appId}/.default`,
            requiredScopes: requiredScopes,
            enabledScopes: enabledScopes,
            missingFromDefault: missingFromDefault
        };

        if (missingFromDefault.length === 0) {
            result.status = TestStatus.PASS;
            result.findings = [
                `Default scope includes all required scopes: ${requiredScopes.join(', ')}`,
                `Enabled scopes: ${enabledScopes.join(', ')}`
            ];
        } else {
            result.status = TestStatus.FAIL;
            result.findings = [
                `Default scope missing required scopes: ${missingFromDefault.join(', ')}`,
                `Available enabled scopes: ${enabledScopes.join(', ')}`
            ];
            result.actionsRequired = [
                `Add missing scopes to application and enable them: ${missingFromDefault.join(', ')}`,
                'Ensure scopes are properly configured in the API permissions section'
            ];
        }

        return result;
    }

    /**
     * Validate publisher name matches expected value
     */
    async validatePublisherName(appId, appDetails, config, result) {
        const expectedPublisher = config?.validationParams?.expectedPublisher;
        const actualPublisher = appDetails.publisherDomain || appDetails.verifiedPublisher?.displayName || 'Unknown';
        
        result.evidence = {
            appId: appId,
            displayName: appDetails.displayName,
            expectedPublisher: expectedPublisher,
            actualPublisher: actualPublisher,
            publisherDomain: appDetails.publisherDomain,
            verifiedPublisher: appDetails.verifiedPublisher
        };

        if (!expectedPublisher) {
            result.status = TestStatus.FAIL;
            result.findings = ['No expected publisher specified in validation configuration'];
            result.actionsRequired = ['Add expectedPublisher to validationParams in test configuration'];
            return result;
        }

        if (actualPublisher.toLowerCase().includes(expectedPublisher.toLowerCase())) {
            result.status = TestStatus.PASS;
            result.findings = [
                `Publisher name matches expected: ${actualPublisher}`,
                `Expected: ${expectedPublisher}`
            ];
        } else {
            result.status = TestStatus.FAIL;
            result.findings = [
                `Publisher name mismatch - Expected: ${expectedPublisher}, Found: ${actualPublisher}`,
                'Publisher information does not match expected value'
            ];
            result.actionsRequired = [
                `Update application publisher to match: ${expectedPublisher}`,
                'Verify publisher domain and verification status'
            ];
        }

        return result;
    }

    /**
     * Validate multi-tenant configuration
     */
    async validateMultiTenant(appId, appDetails, config, result) {
        const isMultiTenant = appDetails.signInAudience !== 'AzureADMyOrg';
        const expectedMultiTenant = config?.validationParams?.requireMultiTenant !== false; // Default to true
        
        result.evidence = {
            appId: appId,
            displayName: appDetails.displayName,
            signInAudience: appDetails.signInAudience,
            isMultiTenant: isMultiTenant,
            expectedMultiTenant: expectedMultiTenant
        };

        if (expectedMultiTenant && isMultiTenant) {
            result.status = TestStatus.PASS;
            result.findings = [
                `Application is correctly configured for multi-tenant access`,
                `Sign-in audience: ${appDetails.signInAudience}`
            ];
        } else if (!expectedMultiTenant && !isMultiTenant) {
            result.status = TestStatus.PASS;
            result.findings = [
                `Application is correctly configured for single-tenant access`,
                `Sign-in audience: ${appDetails.signInAudience}`
            ];
        } else if (expectedMultiTenant && !isMultiTenant) {
            result.status = TestStatus.FAIL;
            result.findings = [
                `Application should be multi-tenant but is configured for single-tenant`,
                `Current sign-in audience: ${appDetails.signInAudience}`
            ];
            result.actionsRequired = [
                'Change sign-in audience to support multi-tenant access',
                'Update application registration in Azure Portal to allow accounts in any organizational directory'
            ];
        } else {
            result.status = TestStatus.WARNING;
            result.findings = [
                `Application is multi-tenant but validation expects single-tenant`,
                `Current sign-in audience: ${appDetails.signInAudience}`
            ];
            result.actionsRequired = [
                'Verify if multi-tenant configuration is intentional',
                'Consider restricting to single-tenant if not needed'
            ];
        }

        return result;
    }

    /**
     * Validate OAuth2 scopes configuration
     */
    async validateOAuth2Scopes(appId, appDetails, config, result) {
        const oauth2Scopes = appDetails.api?.oauth2PermissionScopes || [];
        const requiredScopes = config?.validationParams?.requiredScopes || [];
        const minScopeCount = config?.validationParams?.minScopeCount || 0;
        
        const scopeValues = oauth2Scopes.map(s => s.value);
        const enabledScopes = oauth2Scopes.filter(s => s.isEnabled);
        const missingScopes = requiredScopes.filter(required => !scopeValues.includes(required));
        
        result.evidence = {
            appId: appId,
            displayName: appDetails.displayName,
            oauth2Scopes: oauth2Scopes.map(s => ({
                value: s.value,
                isEnabled: s.isEnabled,
                adminConsentDisplayName: s.adminConsentDisplayName
            })),
            scopeCount: oauth2Scopes.length,
            enabledScopeCount: enabledScopes.length,
            requiredScopes: requiredScopes,
            missingScopes: missingScopes
        };

        const issues = [];
        const warnings = [];
        
        // Check for scope overlaps
        const scopeOverlaps = this.detectScopeOverlaps(scopeValues);
        if (scopeOverlaps.length > 0) {
            warnings.push(`Detected ${scopeOverlaps.length} scope overlap(s) - consider removing redundant permissions`);
            result.evidence.scopeOverlaps = scopeOverlaps;
        }
        
        if (oauth2Scopes.length < minScopeCount) {
            issues.push(`Insufficient OAuth2 scopes - Found: ${oauth2Scopes.length}, Required: ${minScopeCount}`);
        }
        
        if (missingScopes.length > 0) {
            issues.push(`Missing required scopes: ${missingScopes.join(', ')}`);
        }
        
        if (enabledScopes.length < oauth2Scopes.length) {
            const disabledCount = oauth2Scopes.length - enabledScopes.length;
            issues.push(`${disabledCount} scope(s) are disabled`);
        }

        if (issues.length === 0 && warnings.length === 0) {
            result.status = TestStatus.PASS;
            result.findings = [
                `OAuth2 scopes properly configured - ${oauth2Scopes.length} scope(s)`,
                `Enabled scopes: ${enabledScopes.map(s => s.value).join(', ')}`
            ];
        } else if (issues.length === 0 && warnings.length > 0) {
            // Only warnings (scope overlaps) - still functional but could be optimized
            result.status = TestStatus.WARNING;
            result.findings = [
                `OAuth2 scopes functional but could be optimized - ${oauth2Scopes.length} scope(s)`,
                `Enabled scopes: ${enabledScopes.map(s => s.value).join(', ')}`,
                ...warnings
            ];
            result.actionsRequired = [
                'Review scope overlaps and remove redundant permissions',
                'Optimize OAuth2 scope configuration for better security posture'
            ];
        } else {
            result.status = TestStatus.FAIL;
            result.findings = [...issues, ...warnings];
            result.actionsRequired = [
                'Add missing OAuth2 scopes to application',
                'Enable all required scopes in application registration',
                'Review API permissions configuration in Azure Portal'
            ];
            if (warnings.length > 0) {
                result.actionsRequired.push('Review and optimize scope overlaps');
            }
        }

        return result;
    }

    /**
     * Validate redirect URI is reachable and contains only close page script
     * 
     * This validation checks that the redirect URI specified in the workload metadata:
     * 1. Is accessible via HTTP GET request
     * 2. Returns valid HTML content
     * 3. Contains only a simple JavaScript call to close the page (window.close())
     * 4. Does not contain suspicious scripts or external resources
     * 
     * This is critical for Fabric workload security as the redirect URI should only
     * be used to close the authentication popup window.
     */
    async validateRedirectUri(appId, appDetails, config, result, manifest) {
        try {
            // Extract redirect URI from manifest
            const redirectUri = manifest?.extensionInformation?.aadAppConfigs?.[0]?.redirectUri;
            
            if (!redirectUri) {
                result.status = TestStatus.FAIL;
                result.findings = ['No redirect URI found in workload metadata'];
                result.evidence = { 
                    appId: appId,
                    redirectUri: null,
                    found: false 
                };
                result.actionsRequired = [
                    'Add redirect URI to extensionInformation.aadAppConfigs[0].redirectUri in workload metadata',
                    'Ensure redirect URI is properly configured for the application'
                ];
                return result;
            }

            result.extractedValue = redirectUri;
            
            // Validate URI format
            let parsedUrl;
            try {
                parsedUrl = new URL(redirectUri);
            } catch (urlError) {
                result.status = TestStatus.FAIL;
                result.findings = [`Invalid redirect URI format: ${redirectUri}`];
                result.evidence = { 
                    appId: appId,
                    redirectUri: redirectUri,
                    validFormat: false,
                    error: urlError.message
                };
                result.actionsRequired = [
                    'Provide a valid HTTPS URL for redirect URI',
                    'Ensure redirect URI follows proper URL format'
                ];
                return result;
            }

            // Ensure HTTPS (security requirement)
            if (parsedUrl.protocol !== 'https:') {
                result.status = TestStatus.FAIL;
                result.findings = [`Redirect URI must use HTTPS protocol: ${redirectUri}`];
                result.evidence = { 
                    appId: appId,
                    redirectUri: redirectUri,
                    protocol: parsedUrl.protocol,
                    httpsRequired: true
                };
                result.actionsRequired = [
                    'Change redirect URI to use HTTPS protocol',
                    'Ensure secure communication for authentication flow'
                ];
                return result;
            }

            // Fetch the redirect URI content
            this.logger.debug(`[EntraAppValidator] Fetching redirect URI: ${redirectUri}`);
            
            const https = require('https');
            const http = require('http');
            
            const requestModule = parsedUrl.protocol === 'https:' ? https : http;
            
            const response = await new Promise((resolve, reject) => {
                const options = {
                    hostname: parsedUrl.hostname,
                    port: parsedUrl.port || (parsedUrl.protocol === 'https:' ? 443 : 80),
                    path: parsedUrl.pathname + parsedUrl.search,
                    method: 'GET',
                    timeout: 10000,
                    headers: {
                        'User-Agent': 'Microsoft-Fabric-Workload-Validator/1.0',
                        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
                    }
                };

                const req = requestModule.request(options, (res) => {
                    let data = '';
                    res.on('data', (chunk) => {
                        data += chunk;
                    });
                    res.on('end', () => {
                        resolve({
                            statusCode: res.statusCode,
                            headers: res.headers,
                            body: data
                        });
                    });
                });

                req.on('error', (error) => {
                    reject(error);
                });

                req.on('timeout', () => {
                    req.destroy();
                    reject(new Error('Request timeout'));
                });

                req.end();
            });

            // Check HTTP response
            if (response.statusCode !== 200) {
                result.status = TestStatus.FAIL;
                result.findings = [`Redirect URI returned HTTP ${response.statusCode}: ${redirectUri}`];
                result.evidence = { 
                    appId: appId,
                    redirectUri: redirectUri,
                    statusCode: response.statusCode,
                    reachable: false
                };
                result.actionsRequired = [
                    'Ensure redirect URI endpoint is accessible and returns HTTP 200',
                    'Check server configuration and network connectivity',
                    'Verify the redirect URI path exists on the server'
                ];
                return result;
            }

            // Analyze the content
            const content = response.body;
            const contentType = response.headers['content-type'] || '';
            
            // Check content type
            if (!contentType.includes('text/html')) {
                result.status = TestStatus.WARNING;
                result.findings = [`Redirect URI does not return HTML content type: ${contentType}`];
                result.evidence = { 
                    appId: appId,
                    redirectUri: redirectUri,
                    contentType: contentType,
                    expectedContentType: 'text/html'
                };
                result.actionsRequired = [
                    'Ensure redirect URI returns HTML content',
                    'Configure server to return proper Content-Type: text/html header'
                ];
            }

            // Analyze HTML content for security compliance
            const contentAnalysis = this.analyzeRedirectUriContent(content);
            
            result.evidence = {
                appId: appId,
                redirectUri: redirectUri,
                reachable: true,
                statusCode: response.statusCode,
                contentType: contentType,
                contentLength: content.length,
                analysis: contentAnalysis
            };

            // Determine validation result based on content analysis
            if (contentAnalysis.hasCloseScript && !contentAnalysis.hasSuspiciousContent) {
                result.status = TestStatus.PASS;
                result.findings = [
                    'Redirect URI is reachable and contains proper close page script',
                    `Content analysis: ${contentAnalysis.summary}`
                ];
            } else if (contentAnalysis.hasCloseScript && contentAnalysis.hasSuspiciousContent) {
                result.status = TestStatus.WARNING;
                result.findings = [
                    'Redirect URI contains close script but has potentially suspicious content',
                    `Content analysis: ${contentAnalysis.summary}`,
                    `Suspicious elements: ${contentAnalysis.suspiciousElements.join(', ')}`
                ];
                result.actionsRequired = [
                    'Review redirect URI content for unnecessary scripts or external resources',
                    'Ensure redirect page only contains window.close() functionality',
                    'Remove any suspicious content from redirect page'
                ];
            } else {
                result.status = TestStatus.FAIL;
                result.findings = [
                    'Redirect URI does not contain required close page script',
                    `Content analysis: ${contentAnalysis.summary}`
                ];
                result.actionsRequired = [
                    'Add window.close() script to redirect URI page',
                    'Ensure redirect page properly closes authentication popup',
                    'Review redirect URI implementation for Fabric workload compliance'
                ];
            }

            return result;

        } catch (error) {
            result.status = TestStatus.FAIL;
            result.findings = [`Failed to validate redirect URI: ${error.message}`];
            result.evidence = { 
                appId: appId,
                redirectUri: manifest?.extensionInformation?.aadAppConfigs?.[0]?.redirectUri,
                error: error.message
            };
            result.actionsRequired = [
                'Check network connectivity to redirect URI',
                'Verify redirect URI server is running and accessible',
                'Review server logs for any errors'
            ];
            return result;
        }
    }

    /**
     * Analyze redirect URI content for security and compliance
     * @param {string} content - HTML content from redirect URI
     * @returns {Object} - Analysis results
     */
    analyzeRedirectUriContent(content) {
        const analysis = {
            hasCloseScript: false,
            hasSuspiciousContent: false,
            suspiciousElements: [],
            scriptCount: 0,
            externalResourceCount: 0,
            summary: ''
        };

        // Convert to lowercase for case-insensitive analysis
        const lowerContent = content.toLowerCase();

        // Check for window.close() script
        if (lowerContent.includes('window.close()') || 
            lowerContent.includes('window.close(') ||
            lowerContent.includes('self.close()')) {
            analysis.hasCloseScript = true;
        }

        // Count script tags
        const scriptMatches = content.match(/<script[^>]*>[\s\S]*?<\/script>/gi) || [];
        analysis.scriptCount = scriptMatches.length;

        // Check for inline scripts
        const inlineScriptMatches = content.match(/on\w+\s*=\s*["'][^"']*["']/gi) || [];
        if (inlineScriptMatches.length > 0) {
            analysis.suspiciousElements.push(`${inlineScriptMatches.length} inline event handlers`);
        }

        // Check for external resources
        const externalResources = [
            ...((content.match(/<script[^>]+src\s*=\s*["']https?:\/\/[^"']+["']/gi) || [])),
            ...((content.match(/<link[^>]+href\s*=\s*["']https?:\/\/[^"']+["']/gi) || [])),
            ...((content.match(/<img[^>]+src\s*=\s*["']https?:\/\/[^"']+["']/gi) || []))
        ];
        analysis.externalResourceCount = externalResources.length;

        if (analysis.externalResourceCount > 0) {
            analysis.suspiciousElements.push(`${analysis.externalResourceCount} external resources`);
        }

        // Check for potentially suspicious content
        const suspiciousPatterns = [
            /fetch\s*\(/gi,
            /xmlhttprequest/gi,
            /eval\s*\(/gi,
            /document\.write/gi,
            /innerhtml/gi,
            /location\.href\s*=/gi,
            /window\.location/gi
        ];

        suspiciousPatterns.forEach(pattern => {
            if (pattern.test(content)) {
                analysis.suspiciousElements.push(pattern.source.replace(/\\/g, ''));
            }
        });

        // Check for non-close related JavaScript
        if (analysis.scriptCount > 0) {
            const nonCloseScripts = scriptMatches.filter(script => {
                const scriptContent = script.toLowerCase();
                return !scriptContent.includes('window.close') && 
                       !scriptContent.includes('self.close') &&
                       scriptContent.trim().length > 50; // Ignore tiny scripts
            });
            
            if (nonCloseScripts.length > 0) {
                analysis.suspiciousElements.push(`${nonCloseScripts.length} non-close scripts`);
            }
        }

        analysis.hasSuspiciousContent = analysis.suspiciousElements.length > 0;

        // Generate summary
        if (analysis.hasCloseScript && !analysis.hasSuspiciousContent) {
            analysis.summary = 'Compliant close page - contains window.close() with no suspicious content';
        } else if (analysis.hasCloseScript && analysis.hasSuspiciousContent) {
            analysis.summary = `Close script present but ${analysis.suspiciousElements.length} suspicious element(s) detected`;
        } else if (!analysis.hasCloseScript && !analysis.hasSuspiciousContent) {
            analysis.summary = 'Simple page but missing required window.close() script';
        } else {
            analysis.summary = `Missing close script and ${analysis.suspiciousElements.length} suspicious element(s) detected`;
        }

        return analysis;
    }

    /**
     * Get access token for Microsoft Graph API with multi-tenant support
     * Uses Azure CLI utilities for account management and token acquisition
     * @param {string} tenantId - Optional tenant ID for cross-tenant scenarios
     * @returns {Promise<string|null>} - Access token or null
     */
    async getAccessToken(tenantId = null) {
        return await this.azUtils.getAccessToken(tenantId, 'https://graph.microsoft.com');
    }

    /**
     * Get application details from Microsoft Graph
     * @param {string} appId - Application ID (GUID)
     * @param {string} accessToken - Microsoft Graph access token
     * @returns {Promise<Object|null>} - Application details or null
     */
    async getApplicationDetails(appId, accessToken) {
        return new Promise((resolve, reject) => {
            // Query by appId (client ID) not by object ID
            // Include additional fields for comprehensive validation
            const selectFields = [
                'id', 'appId', 'displayName', 'signInAudience', 'api', 
                'verifiedPublisher', 'publisherDomain', 'createdDateTime',
                'appRoles', 'requiredResourceAccess'
            ].join(',');
            
            const url = `https://graph.microsoft.com/v1.0/applications?$filter=appId eq '${appId}'&$select=${selectFields}`;
            
            const options = {
                method: 'GET',
                headers: {
                    'Authorization': `Bearer ${accessToken}`,
                    'Content-Type': 'application/json'
                }
            };

            const req = https.request(url, options, (res) => {
                let data = '';

                res.on('data', (chunk) => {
                    data += chunk;
                });

                res.on('end', () => {
                    try {
                        const response = JSON.parse(data);
                        
                        if (res.statusCode === 200) {
                            // Microsoft Graph returns array of results
                            if (response.value && response.value.length > 0) {
                                resolve(response.value[0]);
                            } else {
                                resolve(null); // Not found
                            }
                        } else if (res.statusCode === 404) {
                            resolve(null); // Not found
                        } else {
                            this.logger.warn(`   ⚠️  Microsoft Graph API error: ${res.statusCode} - ${response.error?.message || data}`);
                            resolve(null);
                        }
                    } catch (error) {
                        reject(new Error(`Failed to parse Microsoft Graph response: ${error.message}`));
                    }
                });
            });

            req.on('error', (error) => {
                reject(new Error(`Microsoft Graph API request failed: ${error.message}`));
            });

            req.end();
        });
    }

    /**
     * Detect overlapping OAuth2 scopes that could be redundant
     * @param {Array<string>} scopes - Array of OAuth2 scope values
     * @returns {Array<Object>} - Array of overlap objects with broader and narrower scopes
     */
    detectScopeOverlaps(scopes) {
        const overlaps = [];
        
        // Define common scope overlap patterns
        const overlapPatterns = [
            // Microsoft Graph scopes
            { broader: /^.*\.ReadWrite(\.All)?$/, narrower: /^.*\.Read(\.All)?$/, category: "Microsoft Graph" },
            { broader: /^.*\.ReadWriteAll$/, narrower: /^.*\.ReadAll$/, category: "Microsoft Graph" },
            { broader: /^.*\.ReadWrite\.All$/, narrower: /^.*\.Read\.All$/, category: "Microsoft Graph" },
            { broader: /^.*\.FullControl(\.All)?$/, narrower: /^.*\.(Read|ReadWrite)(\.All)?$/, category: "SharePoint/Office" },
            { broader: /^.*\.Write(\.All)?$/, narrower: /^.*\.Read(\.All)?$/, category: "General Write/Read" },
            
            // Azure AD scopes
            { broader: /^Directory\.ReadWrite\.All$/, narrower: /^Directory\.Read\.All$/, category: "Azure AD Directory" },
            { broader: /^User\.ReadWrite\.All$/, narrower: /^User\.Read(\.All)?$/, category: "Azure AD Users" },
            { broader: /^Group\.ReadWrite\.All$/, narrower: /^Group\.Read\.All$/, category: "Azure AD Groups" },
            { broader: /^Application\.ReadWrite\.All$/, narrower: /^Application\.Read(\.All)?$/, category: "Azure AD Applications" },
            
            // Custom application scopes  
            { broader: /^.*\.Admin(\.All)?$/, narrower: /^.*\.(Read|Write|ReadWrite)(\.All)?$/, category: "Admin vs Standard" },
            { broader: /^.*\.All$/, narrower: /^.*\.Own$/, category: "All vs Own" },
            
            // Office 365 scopes
            { broader: /^Mail\.ReadWrite$/, narrower: /^Mail\.Read$/, category: "Exchange Mail" },
            { broader: /^Calendars\.ReadWrite$/, narrower: /^Calendars\.Read$/, category: "Exchange Calendar" },
            { broader: /^Contacts\.ReadWrite$/, narrower: /^Contacts\.Read$/, category: "Exchange Contacts" },
            { broader: /^Files\.ReadWrite(\.All)?$/, narrower: /^Files\.Read(\.All)?$/, category: "OneDrive/SharePoint Files" },
            { broader: /^Sites\.ReadWrite\.All$/, narrower: /^Sites\.Read\.All$/, category: "SharePoint Sites" },
            
            // Teams scopes
            { broader: /^Team\.ReadWrite\.All$/, narrower: /^Team\.Read\.All$/, category: "Microsoft Teams" },
            { broader: /^Channel\.ReadWrite\.All$/, narrower: /^Channel\.Read\.All$/, category: "Teams Channels" }
        ];
        
        // Check each scope against every other scope for overlaps
        for (let i = 0; i < scopes.length; i++) {
            for (let j = 0; j < scopes.length; j++) {
                if (i === j) continue; // Skip same scope
                
                const scopeA = scopes[i];
                const scopeB = scopes[j];
                
                // Check if scopeA (broader) encompasses scopeB (narrower)
                for (const pattern of overlapPatterns) {
                    if (pattern.broader.test(scopeA) && pattern.narrower.test(scopeB)) {
                        // Extract the base resource name to ensure they're the same resource
                        const baseA = this.extractScopeBase(scopeA);
                        const baseB = this.extractScopeBase(scopeB);
                        
                        if (baseA === baseB) {
                            // Check if we already have this overlap recorded
                            const existingOverlap = overlaps.find(o => 
                                (o.broaderScope === scopeA && o.narrowerScope === scopeB) ||
                                (o.broaderScope === scopeB && o.narrowerScope === scopeA)
                            );
                            
                            if (!existingOverlap) {
                                overlaps.push({
                                    broaderScope: scopeA,
                                    narrowerScope: scopeB,
                                    category: pattern.category,
                                    reason: `${scopeA} already includes the permissions of ${scopeB}`,
                                    recommendation: `Consider removing ${scopeB} as it's redundant with ${scopeA}`
                                });
                            }
                        }
                    }
                }
            }
        }
        
        return overlaps;
    }

    /**
     * Extract the base resource name from a scope (e.g., "User.Read.All" -> "User")
     * @param {string} scope - OAuth2 scope value
     * @returns {string} - Base resource name
     */
    extractScopeBase(scope) {
        // Handle standard patterns: Resource.Action.Scope
        const parts = scope.split('.');
        if (parts.length >= 2) {
            return parts[0]; // Return the resource part (e.g., "User", "Directory", "Mail")
        }
        return scope; // Return as-is if not in expected format
    }

    /**
     * Extract field value with array notation support (e.g., "aadAppConfigs[0].appId")
     * @param {Object} obj - Object to extract from
     * @param {string} fieldPath - Field path with array notation
     * @returns {any} - Extracted value or undefined
     */
    extractArrayFieldValue(obj, fieldPath) {
        if (!obj || !fieldPath) return undefined;
        
        let current = obj;
        const parts = fieldPath.split('.');
        
        for (const part of parts) {
            if (current === undefined || current === null) return undefined;
            
            // Handle array notation like "aadAppConfigs[0]"
            if (part.includes('[') && part.includes(']')) {
                const match = part.match(/^([^[]+)\[(\d+)\]$/);
                if (match) {
                    const [, arrayName, index] = match;
                    const arrayValue = current[arrayName];
                    if (Array.isArray(arrayValue) && parseInt(index) < arrayValue.length) {
                        current = arrayValue[parseInt(index)];
                    } else {
                        return undefined;
                    }
                } else {
                    return undefined; // Invalid array notation
                }
            } else {
                current = current[part];
            }
        }
        
        return current;
    }
}

module.exports = EntraAppValidator;
