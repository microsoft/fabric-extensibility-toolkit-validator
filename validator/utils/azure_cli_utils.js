/**
 * Azure CLI Utilities
 * ===================
 * 
 * Provides utilities for working with Azure CLI across multiple accounts and tenants.
 * Handles account selection, authentication, and token management for different Azure subscriptions.
 * 
 * Key Features:
 * - Multi-account support for different tenants
 * - Automatic account switching based on tenant ID
 * - Access token management with caching
 * - Account discovery and listing
 * - Tenant-aware operations
 * 
 * Usage:
 * ------
 * ```javascript
 * const azUtils = new AzureCliUtils();
 * 
 * // Get token for specific tenant
 * const token = await azUtils.getAccessToken('b1c14d5c-3625-45b3-a430-9552373a0c2f');
 * 
 * // List available accounts
 * const accounts = await azUtils.listAccounts();
 * 
 * // Switch to specific account
 * await azUtils.switchToAccount('user@company.com');
 * ```
 * 
 * Environment Variables:
 * ---------------------
 * - AZURE_ACCESS_TOKEN: Override token (bypasses Azure CLI)
 * - AZURE_TENANT_ID: Default tenant ID for operations
 * - AZURE_ACCOUNT: Default account to use
 * 
 * @class AzureCliUtils
 */

const { exec } = require('child_process');
const { promisify } = require('util');

const execAsync = promisify(exec);

class AzureCliUtils {
    /**
     * Create Azure CLI utilities instance
     * @param {Object} logger - Logger instance (optional)
     * @param {Object} config - Configuration options (including fabricTenantId)
     */
    constructor(logger = null, config = {}) {
        this.logger = logger || require('./logger');
        this.config = {
            timeout: config.timeout || 30000, // 30 second timeout for az commands
            cacheTokens: config.cacheTokens !== false, // Cache tokens by default
            autoSwitchAccounts: config.autoSwitchAccounts !== false, // Auto-switch accounts by default
            fabricTenantId: config.fabricTenantId || config.validation?.fabricTenantId || null, // Fabric tenant ID from config
            ...config
        };
        
        // Token cache: tenantId -> { token, expires }
        this.tokenCache = new Map();
        
        // Account cache
        this.accountsCache = null;
        this.accountsCacheTime = null;
        this.accountsCacheExpiry = 5 * 60 * 1000; // 5 minutes
        
        // Log Fabric tenant configuration if available
        if (this.config.fabricTenantId) {
            this.logger.debug(`[AzureCliUtils] Configured with Fabric tenant: ${this.config.fabricTenantId}`);
        }
    }

    /**
     * Get the configured Fabric tenant ID
     * @returns {string|null} - Configured Fabric tenant ID
     */
    get fabricTenantId() {
        return this.config.fabricTenantId;
    }

    /**
     * Get token caching enabled status
     * @returns {boolean} - Whether token caching is enabled
     */
    get enableTokenCaching() {
        return this.config.cacheTokens;
    }

    /**
     * Get auto account switching enabled status  
     * @returns {boolean} - Whether auto account switching is enabled
     */
    get enableAccountSwitching() {
        return this.config.autoSwitchAccounts;
    }

    /**
     * Get access token for Microsoft Graph API
     * Supports multi-tenant scenarios with automatic account switching
     * 
     * @param {string} tenantId - Optional tenant ID to get token for specific tenant
     * @param {string} resource - Resource URL (default: Microsoft Graph)
     * @param {string} accountHint - Optional account email/username hint
     * @returns {Promise<string|null>} - Access token or null
     */
    async getAccessToken(tenantId = null, resource = 'https://graph.microsoft.com', accountHint = null) {
        // Check environment variable override first
        if (process.env.AZURE_ACCESS_TOKEN) {
            this.logger.debug('[AzureCliUtils] Using access token from environment variable');
            return process.env.AZURE_ACCESS_TOKEN;
        }

        // Use configured Fabric tenant if no tenant specified and fabricTenantId is configured
        if (!tenantId && this.config.fabricTenantId) {
            tenantId = this.config.fabricTenantId;
            this.logger.debug(`[AzureCliUtils] Using configured Fabric tenant: ${tenantId}`);
        }

        // Use default tenant from environment if still not specified
        tenantId = tenantId || process.env.AZURE_TENANT_ID;

        // Check cache if enabled
        if (this.config.cacheTokens && tenantId) {
            const cached = this.tokenCache.get(tenantId);
            if (cached && cached.expires > Date.now()) {
                this.logger.debug(`[AzureCliUtils] Using cached token for tenant ${tenantId}`);
                return cached.token;
            }
        }

        try {
            // If tenant ID is specified, try to switch to appropriate account
            if (tenantId && this.config.autoSwitchAccounts) {
                await this.ensureCorrectAccount(tenantId, accountHint);
            }

            // Build Azure CLI command
            let azCommand = `az account get-access-token --resource "${resource}" --query accessToken -o tsv`;
            
            // Add tenant parameter if specified
            if (tenantId) {
                azCommand += ` --tenant "${tenantId}"`;
            }

            this.logger.debug(`[AzureCliUtils] Executing: ${azCommand.replace(/--tenant "[^"]+"/, '--tenant [REDACTED]')}`);

            const { stdout, stderr } = await execAsync(azCommand, { 
                timeout: this.config.timeout,
                env: { ...process.env }
            });

            if (stderr) {
                this.logger.debug(`[AzureCliUtils] Azure CLI stderr: ${stderr}`);
            }

            const token = stdout.trim();
            
            if (!token) {
                this.logger.warn('[AzureCliUtils] Azure CLI returned empty token');
                return null;
            }

            // Cache the token if enabled
            if (this.config.cacheTokens && tenantId) {
                // Tokens typically expire in 1 hour, cache for 50 minutes to be safe
                const expires = Date.now() + (50 * 60 * 1000);
                this.tokenCache.set(tenantId, { token, expires });
                this.logger.debug(`[AzureCliUtils] Cached token for tenant ${tenantId}`);
            }

            this.logger.debug(`[AzureCliUtils] Successfully obtained access token (${token.length} chars)`);
            return token;

        } catch (error) {
            this.logger.warn(`[AzureCliUtils] Failed to get access token: ${error.message}`);
            
            // Provide helpful error messages based on common issues
            if (error.message.includes('not logged in')) {
                this.logger.info('[AzureCliUtils] Hint: Run "az login" to authenticate with Azure CLI');
            } else if (error.message.includes('No subscriptions found')) {
                this.logger.info('[AzureCliUtils] Hint: Ensure you have access to Azure subscriptions in the target tenant');
            } else if (error.message.includes('timeout')) {
                this.logger.info('[AzureCliUtils] Hint: Azure CLI command timed out, check network connectivity');
            }
            
            return null;
        }
    }

    /**
     * List all available Azure accounts
     * @returns {Promise<Array<Object>|null>} - Array of account objects or null on error
     */
    async listAccounts() {
        // Check cache first
        if (this.accountsCache && this.accountsCacheTime && 
            (Date.now() - this.accountsCacheTime) < this.accountsCacheExpiry) {
            this.logger.debug('[AzureCliUtils] Using cached accounts list');
            return this.accountsCache;
        }

        try {
            this.logger.debug('[AzureCliUtils] Fetching Azure accounts...');
            
            const { stdout, stderr } = await execAsync('az account list --output json', {
                timeout: this.config.timeout
            });

            if (stderr) {
                this.logger.debug(`[AzureCliUtils] Azure CLI stderr: ${stderr}`);
            }

            const accounts = JSON.parse(stdout);
            
            // Cache the results
            this.accountsCache = accounts;
            this.accountsCacheTime = Date.now();
            
            this.logger.debug(`[AzureCliUtils] Found ${accounts.length} Azure accounts`);
            return accounts;

        } catch (error) {
            this.logger.warn(`[AzureCliUtils] Failed to list accounts: ${error.message}`);
            return null;
        }
    }

    /**
     * Get current active Azure account
     * @returns {Promise<Object|null>} - Current account object or null
     */
    async getCurrentAccount() {
        try {
            const { stdout } = await execAsync('az account show --output json', {
                timeout: this.config.timeout
            });

            const account = JSON.parse(stdout);
            this.logger.debug(`[AzureCliUtils] Current account: ${account.user?.name} (${account.tenantId})`);
            return account;

        } catch (error) {
            this.logger.warn(`[AzureCliUtils] Failed to get current account: ${error.message}`);
            return null;
        }
    }

    /**
     * Switch to specific Azure account by email/username
     * @param {string} accountName - Account email or username
     * @returns {Promise<boolean>} - Success status
     */
    async switchToAccount(accountName) {
        try {
            this.logger.debug(`[AzureCliUtils] Switching to account: ${accountName}`);
            
            const { stdout, stderr } = await execAsync(`az account set --subscription "${accountName}"`, {
                timeout: this.config.timeout
            });

            if (stderr) {
                this.logger.debug(`[AzureCliUtils] Account switch stderr: ${stderr}`);
            }

            this.logger.debug(`[AzureCliUtils] Successfully switched to account: ${accountName}`);
            
            // Clear token cache since we switched accounts
            this.tokenCache.clear();
            
            return true;

        } catch (error) {
            this.logger.warn(`[AzureCliUtils] Failed to switch to account ${accountName}: ${error.message}`);
            return false;
        }
    }

    /**
     * Find account for specific tenant ID
     * @param {string} tenantId - Target tenant ID
     * @returns {Promise<Object|null>} - Account object or null if not found
     */
    async findAccountForTenant(tenantId) {
        const accounts = await this.listAccounts();
        if (!accounts) return null;

        const account = accounts.find(acc => acc.tenantId === tenantId);
        if (account) {
            this.logger.debug(`[AzureCliUtils] Found account for tenant ${tenantId}: ${account.user?.name}`);
        } else {
            this.logger.debug(`[AzureCliUtils] No account found for tenant ${tenantId}`);
        }
        
        return account;
    }

    /**
     * Ensure we're using the correct account for the specified tenant
     * @param {string} tenantId - Target tenant ID
     * @param {string} accountHint - Optional account hint
     * @returns {Promise<boolean>} - Success status
     */
    async ensureCorrectAccount(tenantId, accountHint = null) {
        try {
            // Get current account
            const currentAccount = await this.getCurrentAccount();
            
            // If we're already in the correct tenant, no need to switch
            if (currentAccount && currentAccount.tenantId === tenantId) {
                this.logger.debug(`[AzureCliUtils] Already using correct tenant: ${tenantId}`);
                return true;
            }

            // Find account for target tenant
            let targetAccount = null;
            
            if (accountHint) {
                // If account hint provided, try to use it
                const accounts = await this.listAccounts();
                targetAccount = accounts?.find(acc => 
                    acc.tenantId === tenantId && 
                    (acc.user?.name?.includes(accountHint) || acc.name?.includes(accountHint))
                );
            }
            
            if (!targetAccount) {
                // Find any account in the target tenant
                targetAccount = await this.findAccountForTenant(tenantId);
            }

            if (!targetAccount) {
                this.logger.warn(`[AzureCliUtils] No account found for tenant ${tenantId}`);
                return false;
            }

            // Switch to the target account
            const switchSuccess = await this.switchToAccount(targetAccount.name || targetAccount.id);
            
            if (switchSuccess) {
                this.logger.debug(`[AzureCliUtils] Successfully switched to tenant ${tenantId}`);
            }
            
            return switchSuccess;

        } catch (error) {
            this.logger.warn(`[AzureCliUtils] Failed to ensure correct account for tenant ${tenantId}: ${error.message}`);
            return false;
        }
    }

    /**
     * Check if Azure CLI is available and user is logged in
     * @returns {Promise<boolean>} - Availability status
     */
    async isAvailable() {
        try {
            await execAsync('az account show', { timeout: 5000 });
            return true;
        } catch (error) {
            this.logger.debug(`[AzureCliUtils] Azure CLI not available: ${error.message}`);
            return false;
        }
    }

    /**
     * Get tenant information for current account
     * @returns {Promise<Object|null>} - Tenant information or null
     */
    async getTenantInfo() {
        try {
            const { stdout } = await execAsync('az account tenant list --output json', {
                timeout: this.config.timeout
            });

            const tenants = JSON.parse(stdout);
            this.logger.debug(`[AzureCliUtils] Found ${tenants.length} accessible tenants`);
            return tenants;

        } catch (error) {
            this.logger.warn(`[AzureCliUtils] Failed to get tenant info: ${error.message}`);
            return null;
        }
    }

    /**
     * Clear all cached tokens and accounts
     */
    clearCache() {
        this.tokenCache.clear();
        this.accountsCache = null;
        this.accountsCacheTime = null;
        this.logger.debug('[AzureCliUtils] Cleared all caches');
    }

    /**
     * Get usage statistics
     * @returns {Object} - Usage statistics
     */
    getStats() {
        return {
            cachedTokens: this.tokenCache.size,
            accountsCached: !!this.accountsCache,
            cacheEnabled: this.config.cacheTokens,
            autoSwitchEnabled: this.config.autoSwitchAccounts
        };
    }
}

module.exports = AzureCliUtils;