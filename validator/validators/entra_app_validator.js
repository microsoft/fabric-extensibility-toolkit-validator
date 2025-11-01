/**
 * Entra App Validator Module
 * ===========================
 * 
 * Validates Microsoft Entra (Azure AD) application registration and scopes.
 * Checks if application exists and validates default scopes configuration.
 * 
 * Purpose:
 * --------
 * Ensures workload Entra applications are properly configured:
 * - Application exists and is accessible
 * - Correct OAuth2 permission scopes (.default scope)
 * - Multi-tenant configuration
 * - Required API permissions are exposed
 * 
 * Validation Flow:
 * ---------------
 * 1. Extract application ID (GUID) from manifest using field path
 * 2. Query Microsoft Graph API to retrieve application details
 * 3. Validate application exists and is accessible
 * 4. Check OAuth2 permission scopes (delegated permissions)
 * 5. Identify .default scope configuration
 * 6. Return result with scope details and recommendations
 * 
 * Application ID Extraction:
 * -------------------------
 * Extracts Entra application ID DIRECTLY from manifest using field paths:
 * - Uses config.field to locate app ID in manifest
 * - Supports dot-notation paths (e.g., "product.aadAppId")
 * - Handles nested objects
 * - Validates GUID format
 * 
 * Microsoft Graph API Requirements:
 * --------------------------------
 * This validator requires Microsoft Graph API access:
 * - **Authentication**: Uses Azure CLI credentials or environment variables
 * - **Required Permissions**: Application.Read.All (delegated or application)
 * - **Endpoint**: https://graph.microsoft.com/v1.0/applications
 * 
 * Configuration Example:
 * ---------------------
 * ```json
 * {
 *   "field": "product.aadAppId",
 *   "requiredScopes": ["user.read", "openid", "profile"],
 *   "checkMultiTenant": true
 * }
 * ```
 * 
 * Common Use Cases:
 * ----------------
 * - Validate workload AAD app registration
 * - Check OAuth2 scope configuration
 * - Verify multi-tenant setup
 * - Audit API permission exposure
 * - Validate app ID format and existence
 * 
 * Default Scope (.default):
 * ------------------------
 * The .default scope is a special OAuth2 scope that includes:
 * - All permissions the user has consented to for the application
 * - All scopes listed in oauth2PermissionScopes with isEnabled=true
 * - Format: `api://{appId}/.default`
 * 
 * Error Handling:
 * --------------
 * Returns detailed error information for:
 * - Missing or invalid application ID in manifest
 * - Application not found (404)
 * - Authentication failures (401, 403)
 * - Network/API errors
 * - Invalid scope configuration
 * 
 * @module validator/validators/entra_app_validator
 * @extends BaseValidator
 */

const BaseValidator = require('./base_validator');
const TestStatus = require('./test_status');
const https = require('https');
const { exec } = require('child_process');
const { promisify } = require('util');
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
     * @param {Object} config - Validator configuration
     */
    constructor(config = {}) {
        super('ENTRA_APP', config);
        this.accessToken = null;
    }

    /**
     * Perform Entra App Validation
     * ============================
     * 
     * Validates Entra application exists and checks OAuth2 scope configuration.
     * 
     * Validation Steps:
     * 1. Extract application ID from manifest using config.field path
     * 2. Validate GUID format
     * 3. Authenticate to Microsoft Graph API
     * 4. Query application details by appId
     * 5. Validate application exists and is accessible
     * 6. Extract OAuth2 permission scopes
     * 7. Identify .default scope configuration
     * 8. Check for required scopes (if specified)
     * 9. Return result with scope details
     * 
     * Configuration Parameters:
     * ------------------------
     * @param {string} config.field - Manifest field path to app ID (required)
     * @param {string[]} config.requiredScopes - Required OAuth2 scopes (optional)
     * @param {boolean} config.checkMultiTenant - Verify multi-tenant setup (optional)
     * 
     * Return Values:
     * -------------
     * Success (app exists with scopes):
     * {
     *   status: 'PASS',
     *   findings: ['Application found with 3 OAuth2 scopes'],
     *   extractedValue: '12345678-1234-1234-1234-123456789abc',
     *   evidence: {
     *     appId: '...',
     *     displayName: 'My Workload',
     *     scopes: ['user.read', 'openid', 'profile'],
     *     defaultScope: 'api://12345678-1234-1234-1234-123456789abc/.default'
     *   }
     * }
     * 
     * Failure (app not found):
     * {
     *   status: 'FAIL',
     *   findings: ['Application not found in Microsoft Entra'],
     *   actionsRequired: ['Verify application ID and ensure it is registered in Entra']
     * }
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
            // Extract application ID from manifest
            let appId = null;
            if (config?.field) {
                appId = this.extractManifestValue(manifest, config.field);
            }

            if (!appId) {
                result.status = TestStatus.FAIL;
                result.findings = ['No Entra application ID found in manifest'];
                result.evidence = { error: 'Could not extract application ID from manifest' };
                result.actionsRequired = [`Add application ID to manifest field: ${config?.field || 'product.aadAppId'}`];
                return result;
            }

            // Validate GUID format
            const guidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
            if (!guidRegex.test(appId)) {
                result.status = TestStatus.FAIL;
                result.findings = [`Invalid application ID format: ${appId}`];
                result.evidence = { invalidAppId: appId };
                result.actionsRequired = ['Ensure application ID is a valid GUID format (xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx)'];
                return result;
            }

            result.extractedValue = appId;

            // Get access token for Microsoft Graph
            const token = await this.getAccessToken();
            if (!token) {
                result.status = TestStatus.FAIL;
                result.findings = ['Failed to authenticate to Microsoft Graph API'];
                result.evidence = { error: 'Could not obtain access token' };
                result.actionsRequired = [
                    'Ensure Azure CLI is installed and authenticated (az login)',
                    'Or set AZURE_ACCESS_TOKEN environment variable'
                ];
                return result;
            }

            // Query Microsoft Graph for application details
            const appDetails = await this.getApplicationDetails(appId, token);
            
            if (!appDetails) {
                result.status = TestStatus.FAIL;
                result.findings = [`Application ${appId} not found in Microsoft Entra`];
                result.evidence = { appId: appId, found: false };
                result.actionsRequired = [
                    'Verify the application ID is correct',
                    'Ensure the application is registered in Microsoft Entra',
                    'Check if you have permissions to view the application'
                ];
                return result;
            }

            // Application found - extract details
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

        } catch (error) {
            result.status = TestStatus.FAIL;
            result.findings = [`Entra app validation error: ${error.message}`];
            result.evidence = { error: error.message, stack: error.stack };
            result.actionsRequired = ['Review Entra app validation configuration and ensure Microsoft Graph API access'];
            return result;
        }
    }

    /**
     * Get access token for Microsoft Graph API
     * Uses Azure CLI (az account get-access-token) or environment variable
     * @returns {Promise<string|null>} - Access token or null
     */
    async getAccessToken() {
        // Check environment variable first
        if (process.env.AZURE_ACCESS_TOKEN) {
            return process.env.AZURE_ACCESS_TOKEN;
        }

        try {
            // Use Azure CLI to get access token
            const { stdout } = await execAsync('az account get-access-token --resource https://graph.microsoft.com --query accessToken -o tsv');
            const token = stdout.trim();
            return token || null;
        } catch (error) {
            console.log(`   ⚠️  Could not get access token from Azure CLI: ${error.message}`);
            return null;
        }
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
            const url = `https://graph.microsoft.com/v1.0/applications?$filter=appId eq '${appId}'&$select=id,appId,displayName,signInAudience,api`;
            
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
                            console.log(`   ⚠️  Microsoft Graph API error: ${res.statusCode} - ${response.error?.message || data}`);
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
}

module.exports = EntraAppValidator;
