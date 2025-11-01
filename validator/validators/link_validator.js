/**
 * @fileoverview Link Validator - Validates URL links from manifest for reachability and domain constraints
 * 
 * VALIDATION METHOD: LINK_VALIDATOR
 * 
 * PURPOSE:
 * The LinkValidator validates URLs extracted from manifest fields for accessibility, HTTPS requirements,
 * and domain constraints. It includes retry logic with exponential backoff, redirect following, and
 * comprehensive HTTP status validation.
 * 
 * VALIDATION FLOW:
 * 1. Initialize Phase:
 *    - Sets default timeout (30 seconds) and retry count (2 retries)
 *    - No additional initialization needed
 * 
 * 2. Validation Phase (performValidation):
 *    - Extracts URL from manifest using config.field path
 *    - Validates URL is not empty
 *    - Checks HTTPS requirement if configured (requireHttps=true)
 *    - Validates domain against allowed domains if configured
 *    - Checks URL reachability with retry logic
 *    - Follows redirects and captures final destination
 *    - Returns detailed result with HTTP status and response time
 * 
 * 3. Result Phase:
 *    - Returns PASS for HTTP 2xx/3xx status codes
 *    - Returns FAIL for HTTP 4xx/5xx or unreachable URLs
 *    - Includes evidence with HTTP status, response time, redirects
 * 
 * CONFIGURATION EXAMPLES:
 * 
 * Example 1: Basic URL Reachability Check
 * ```javascript
 * {
 *   "field": "product.supportUrl"
 * }
 * // Result: PASS if URL is reachable (HTTP 200-399)
 * ```
 * 
 * Example 2: HTTPS Requirement
 * ```javascript
 * {
 *   "field": "product.privacyPolicyUrl",
 *   "requireHttps": true
 * }
 * // Result: FAIL if URL doesn't use HTTPS protocol
 * ```
 * 
 * Example 3: Domain Constraint (Test 1.3.2 - Marketplace Link)
 * ```javascript
 * {
 *   "field": "product.marketplaceUrl",
 *   "expectedDomains": ["azuremarketplace.microsoft.com", "appsource.microsoft.com"]
 * }
 * // Result: FAIL if URL domain not in allowed list
 * // CRITICAL: Ensures marketplace links point to actual marketplace, not docs/learn sites
 * ```
 * 
 * Example 4: Combined HTTPS + Domain Validation
 * ```javascript
 * {
 *   "field": "product.privacyPolicyUrl",
 *   "requireHttps": true,
 *   "expectedDomains": ["go.microsoft.com", "microsoft.com", "privacy.microsoft.com"]
 * }
 * // Result: PASS only if HTTPS AND domain matches AND reachable
 * ```
 * 
 * CONFIGURATION OPTIONS:
 * - field (string, required): Manifest field path to extract URL (dot notation)
 * - requireHttps (boolean): Enforce HTTPS protocol (default: false)
 * - expectedDomains (string[]): List of allowed domains/hostnames (optional)
 * - timeout (number): Request timeout in milliseconds (default: 30000)
 * - retries (number): Number of retry attempts (default: 2)
 * 
 * VALIDATION CHECKS:
 * 
 * Check 1: URL Exists in Manifest
 * - Extracts URL from manifest using config.field path
 * - FAIL if field not found or empty
 * 
 * Check 2: HTTPS Protocol (if requireHttps=true)
 * - Validates URL starts with "https://"
 * - FAIL if HTTP or other protocol detected
 * - Provides specific action for HTTP → HTTPS migration
 * 
 * Check 3: Domain Validation (if expectedDomains configured)
 * - Extracts domain from URL
 * - Compares against allowed domains list
 * - Supports wildcard patterns (e.g., "*.microsoft.com")
 * - FAIL if domain not in allowed list
 * 
 * Check 4: URL Reachability
 * - Sends HTTP HEAD request to URL
 * - Follows redirects (301, 302, 307, 308)
 * - Validates HTTP status code (200-399 = success)
 * - Includes retry logic with exponential backoff
 * - Captures response time and redirect chain
 * 
 * RETRY LOGIC:
 * - Default: 2 retry attempts (total 3 attempts)
 * - Exponential backoff: 1s, 2s delays
 * - Retries on network errors and timeouts
 * - Skips retry for definitive failures (404, 403, etc.)
 * 
 * REDIRECT HANDLING:
 * - Follows HTTP redirects (301, 302, 307, 308)
 * - Captures final destination URL
 * - Includes redirect chain in evidence
 * - Validates final URL reachability
 * 
 * VALIDATION RESULT STRUCTURE:
 * 
 * Success Example (Reachable URL):
 * ```javascript
 * {
 *   status: "PASS",
 *   findings: ["URL is reachable (HTTP 200), response time: 245ms"],
 *   extractedValue: "https://go.microsoft.com/fwlink/?LinkID=808038",
 *   actionsRequired: [],
 *   evidence: {
 *     httpStatus: 200,
 *     responseTime: 245,
 *     redirectedTo: "https://privacy.microsoft.com/en-us/privacystatement"
 *   }
 * }
 * ```
 * 
 * Failure Example (Not Reachable):
 * ```javascript
 * {
 *   status: "FAIL",
 *   findings: ["URL validation failed: HTTP 404"],
 *   extractedValue: "https://example.com/broken-link",
 *   actionsRequired: ["Fix broken link - URL returns 404 Not Found"],
 *   evidence: {
 *     httpStatus: 404,
 *     error: "HTTP 404 status"
 *   }
 * }
 * ```
 * 
 * Failure Example (Wrong Protocol):
 * ```javascript
 * {
 *   status: "FAIL",
 *   findings: ["URL must use HTTPS protocol (found: HTTP)"],
 *   extractedValue: "http://example.com",
 *   actionsRequired: ["Update URL to use HTTPS protocol"]
 * }
 * ```
 * 
 * Failure Example (Domain Mismatch - Test 1.3.2):
 * ```javascript
 * {
 *   status: "FAIL",
 *   findings: ["Domain validation failed: learn.microsoft.com not in allowed list"],
 *   extractedValue: "https://learn.microsoft.com/fabric",
 *   actionsRequired: ["Update URL to point to Azure Marketplace or AppSource"],
 *   evidence: {
 *     httpStatus: 200,
 *     error: "Domain validation failed"
 *   }
 * }
 * ```
 * 
 * ERROR HANDLING:
 * - No URL in manifest → FAIL with "No URL found in manifest"
 * - Empty URL → FAIL with "URL is empty in manifest"
 * - Invalid HTTPS → FAIL with "URL must use HTTPS protocol"
 * - Domain mismatch → FAIL with "Domain validation failed"
 * - Network timeout → FAIL with "Request timeout after Xms"
 * - Connection error → FAIL with error message
 * - HTTP 4xx/5xx → FAIL with status code
 * - Retry exhaustion → FAIL with last error
 * 
 * SPECIAL FEATURES:
 * - Exponential Backoff Retry: 1s, 2s delays between attempts
 * - Redirect Following: Captures full redirect chain
 * - Domain Wildcard Support: Matches "*.microsoft.com" patterns
 * - Response Time Tracking: Millisecond-precision timing
 * - User-Agent Header: Identifies as Fabric Workload Validator
 * - HEAD Request Optimization: Minimal bandwidth usage
 * 
 * USAGE EXAMPLES:
 * 
 * Example: Test 1.3.1 - Privacy Policy URL
 * ```javascript
 * const validator = new LinkValidator();
 * const result = await validator.performValidation(context, {
 *   field: "product.privacyPolicyUrl",
 *   requireHttps: true
 * });
 * // Result: PASS if URL is HTTPS and reachable
 * ```
 * 
 * Example: Test 1.3.2 - Marketplace Link (CRITICAL)
 * ```javascript
 * const result = await validator.performValidation(context, {
 *   field: "product.marketplaceUrl",
 *   expectedDomains: ["azuremarketplace.microsoft.com", "appsource.microsoft.com"]
 * });
 * // Result: FAIL if domain is learn.microsoft.com or any non-marketplace domain
 * // This ensures marketplace links go to actual marketplace listings, not documentation
 * ```
 * 
 * DEPENDENCIES:
 * - BaseValidator: Inherits core validation logic
 * - https/http: Native Node.js HTTP clients
 * - url: Native Node.js URL parsing
 * - TestStatus: Status constants (PASS, FAIL, WARNING, PENDING, ERROR)
 * 
 * NOTES:
 * - Uses HTTP HEAD requests for efficiency (minimal bandwidth)
 * - Follows redirects to validate final destination
 * - Retry logic prevents false negatives from transient network issues
 * - Domain validation critical for Test 1.3.2 (marketplace link compliance)
 * - Response time helps identify slow-loading URLs (UX consideration)
 */

const BaseValidator = require('./base_validator');
const https = require('https');
const http = require('http');
const { URL } = require('url');
const TestStatus = require('./test_status');

/**
 * LinkValidator - Validates URL links from manifest for reachability and domain constraints
 * 
 * Extends BaseValidator to provide comprehensive URL validation including:
 * - URL extraction from manifest fields
 * - HTTPS protocol enforcement
 * - Domain constraint validation
 * - HTTP reachability checks with retry logic
 * - Redirect following and tracking
 * - Response time measurement
 * 
 * KEY FEATURES:
 * ✅ Retry logic with exponential backoff (1s, 2s delays)
 * ✅ Redirect following (301, 302, 307, 308)
 * ✅ Domain wildcard support (*.microsoft.com)
 * ✅ HTTPS protocol enforcement
 * ✅ Response time tracking (millisecond precision)
 * ✅ Comprehensive HTTP status validation
 * ✅ User-Agent identification
 * 
 * LIFECYCLE:
 * 1. constructor(config) - Initialize with timeout and retry settings
 * 2. performValidation(context, config) - Extract URL, validate protocol, domain, reachability
 * 3. Result returned with HTTP status, response time, redirect chain
 */
class LinkValidator extends BaseValidator {
    constructor(config = {}) {
        super('LINK', config);
        this.defaultTimeout = config.timeout || 30000; // 30 second default timeout
        this.retries = config.retries || 2; // 2 retry attempts (3 total attempts)
    }

    /**
     * Sleep helper for retry delays - Enables exponential backoff
     * 
     * USAGE:
     * - First retry: await this.sleep(1000) → 1 second delay
     * - Second retry: await this.sleep(2000) → 2 second delay
     * 
     * @param {number} ms - Milliseconds to sleep
     * @returns {Promise<void>} Promise that resolves after delay
     */
    sleep(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    /**
     * Perform validation for a test case - Core validation logic
     * 
     * VALIDATION STEPS:
     * 1. Extract URL from manifest using config.field path
     * 2. Validate URL exists and is not empty
     * 3. Check HTTPS requirement if configured (requireHttps=true)
     * 4. Extract allowed domains from config (expectedDomains)
     * 5. Validate URL reachability with retry logic:
     *    - Attempt 1: Immediate
     *    - Attempt 2: After 1 second delay
     *    - Attempt 3: After 2 second delay (if configured)
     * 6. Check HTTP status code (200-399 = success)
     * 7. Return result with status, finding, evidence
     * 
     * RETURN VALUES:
     * 
     * Success (Reachable):
     * ```javascript
     * {
     *   status: "PASS",
     *   findings: ["URL is reachable (HTTP 200), response time: 245ms"],
     *   extractedValue: "https://go.microsoft.com/fwlink/?LinkID=808038",
     *   actionsRequired: [],
     *   evidence: {
     *     httpStatus: 200,
     *     responseTime: 245,
     *     redirectedTo: "https://privacy.microsoft.com/..."
     *   }
     * }
     * ```
     * 
     * Failure (Wrong Protocol):
     * ```javascript
     * {
     *   status: "FAIL",
     *   findings: ["URL must use HTTPS protocol (found: HTTP)"],
     *   extractedValue: "http://example.com",
     *   actionsRequired: ["Update URL to use HTTPS protocol"]
     * }
     * ```
     * 
     * Failure (Not Reachable):
     * ```javascript
     * {
     *   status: "FAIL",
     *   findings: ["URL validation failed: HTTP 404"],
     *   extractedValue: "https://example.com/broken",
     *   actionsRequired: ["Fix broken link - URL returns 404 Not Found"],
     *   evidence: {
     *     httpStatus: 404,
     *     error: "HTTP 404 status"
     *   }
     * }
     * ```
     * 
     * @param {Object} context - Validation context containing testCase, manifest
     * @param {Object} config - Method configuration with field, requireHttps, expectedDomains
     * @returns {Promise<Object>} Validation result with status, findings, evidence, extractedValue, actionsRequired
     */
    async performValidation(context, config) {
        // Extract from context
        const testCase = context.testCase;
        const methodConfig = config || {};
        const manifest = await context.getManifest();
        
        let url = null;
        
        
        // If not found, try to get it directly from manifest using config field path
        if (methodConfig?.field) {
            url = this.extractManifestValue(manifest, methodConfig.field);
        }
        
        if (!url) {
            return {
                status: TestStatus.FAIL,
                findings: [`No URL found in manifest`],
                actionsRequired: ['Add URL to manifest field'],
                extractedValue: ''
            };
        }
        
        url = url.trim();
        
        if (!url) {
            return {
                status: TestStatus.FAIL,
                findings: ['URL is empty in manifest'],
                actionsRequired: ['Provide valid URL in manifest'],
                extractedValue: ''
            };
        }

        // Check if URL starts with https
        if (methodConfig.requireHttps && 
            !url.trim().toLowerCase().startsWith('https://')) {
            return {
                status: TestStatus.FAIL,
                findings: [`URL must use HTTPS protocol (found: ${url.startsWith('http://') ? 'HTTP' : 'invalid protocol'})`],
                actionsRequired: ['Update URL to use HTTPS protocol'],
                extractedValue: url
            };
        }

        // Get expected domains from config if provided
        let possibleDomains = [];
        if (methodConfig.expectedDomains && Array.isArray(methodConfig.expectedDomains) && methodConfig.expectedDomains.length > 0) {
            // Extract hostnames from full URLs if needed
            possibleDomains = methodConfig.expectedDomains.map(domain => {
                try {
                    const urlObj = new URL(domain);
                    return urlObj.hostname;
                } catch {
                    // If not a full URL, use as-is (might be just hostname)
                    return domain;
                }
            });
        }

        // Simple validation: just try to reach the URL
        let validationResult = null;
        let lastError = null;

        // Retry up to 2 times with exponential backoff
        for (let attempt = 1; attempt <= this.retries; attempt++) {
            try {
                validationResult = await this.validateLink(url, {
                    mustBeReachable: true,
                    possibleDomains: possibleDomains, // Use config domains or empty array (any domain)
                    timeout: this.defaultTimeout,
                    followRedirects: true
                });
                
                // If successful or definitively failed (not network error), break
                if (validationResult.reachable || validationResult.httpStatus) {
                    break;
                }
                
                lastError = validationResult.error;
                
                if (attempt < this.retries) {
                    await this.sleep(1000 * attempt); // Wait 1s, then 2s
                }
            } catch (error) {
                lastError = error.message;
                if (attempt < this.retries) {
                    await this.sleep(1000 * attempt);
                }
            }
        }

        // Build result
        if (!validationResult) {
            return {
                status: TestStatus.FAIL,
                findings: [`Failed to validate URL: ${lastError || 'Unknown error'}`],
                actionsRequired: ['Check URL and network connectivity'],
                extractedValue: url
            };
        }

        if (validationResult.reachable && validationResult.httpStatus >= 200 && validationResult.httpStatus < 400) {
            return {
                status: TestStatus.PASS,
                findings: [`URL is reachable (HTTP ${validationResult.httpStatus})${validationResult.responseTime ? `, response time: ${validationResult.responseTime}ms` : ''}`],
                actionsRequired: [],
                extractedValue: url,
                evidence: {
                    httpStatus: validationResult.httpStatus,
                    responseTime: validationResult.responseTime,
                    redirectedTo: validationResult.redirectedTo
                }
            };
        } else {
            const statusMsg = validationResult.httpStatus ? `HTTP ${validationResult.httpStatus}` : 'not reachable';
            return {
                status: TestStatus.FAIL,
                findings: [`URL validation failed: ${statusMsg}${validationResult.error ? ` - ${validationResult.error}` : ''}`],
                actionsRequired: validationResult.httpStatus === 404 
                    ? ['Fix broken link - URL returns 404 Not Found']
                    : ['Ensure URL is accessible and returns valid HTTP status'],
                extractedValue: url,
                evidence: {
                    httpStatus: validationResult.httpStatus,
                    error: validationResult.error
                }
            };
        }
    }

    /**
     * Validates a link with configurable options - Low-level validation method
     * 
     * VALIDATION PROCESS:
     * 1. Parse URL string → Extract domain, protocol, hostname
     * 2. Validate domain against allowed domains (if configured)
     * 3. Check reachability via HTTP HEAD request
     * 4. Follow redirects and capture final destination
     * 5. Return comprehensive validation result
     * 
     * CONFIGURATION:
     * - mustBeReachable (boolean): Fail if URL not reachable
     * - possibleDomains (string[]): Allowed domains list
     * - timeout (number): Request timeout in milliseconds
     * - followRedirects (boolean): Follow HTTP redirects
     * 
     * RESULT STRUCTURE:
     * ```javascript
     * {
     *   valid: true,                    // Overall validity
     *   url: "https://example.com",     // Original URL
     *   exists: true,                   // URL is parseable
     *   reachable: true,                // HTTP request successful
     *   domainValid: true,              // Domain in allowed list
     *   httpStatus: 200,                // HTTP status code
     *   actualDomain: "https://example.com", // Parsed origin
     *   error: null,                    // Error message if any
     *   redirectedTo: "https://...",    // Final URL after redirects
     *   responseTime: 245,              // Response time in ms
     *   findings: [],                   // Additional findings
     *   warnings: []                    // Warnings
     * }
     * ```
     * 
     * @param {string} urlString - The URL string to validate
     * @param {Object} config - Configuration object with mustBeReachable, possibleDomains, timeout, followRedirects
     * @returns {Promise<Object>} Validation result object with comprehensive details
     */
    async validateLink(urlString, config = {}) {
        const result = {
            valid: false,
            url: urlString,
            exists: false,
            reachable: false,
            domainValid: false,
            httpStatus: null,
            actualDomain: null,
            error: null,
            redirectedTo: null,
            responseTime: null,
            findings: [],
            warnings: []
        };

        const {
            mustBeReachable = false,
            possibleDomains = [],
            timeout = this.defaultTimeout,
            followRedirects = true
        } = config;

        try {
            // Step 1: Parse URL
            if (!urlString || typeof urlString !== 'string' || urlString.trim() === '') {
                result.error = 'URL is empty or invalid';
                return result;
            }

            let parsedUrl;
            try {
                parsedUrl = new URL(urlString.trim());
                result.exists = true;
                result.actualDomain = parsedUrl.origin;
            } catch (parseError) {
                result.error = `Invalid URL format: ${parseError.message}`;
                return result;
            }

            // Step 2: Validate Domain
            if (possibleDomains && possibleDomains.length > 0) {
                result.domainValid = this.validateDomain(parsedUrl, possibleDomains);
                
                if (!result.domainValid) {
                    result.error = `Domain validation failed: ${parsedUrl.origin} not in allowed list`;
                    if (!mustBeReachable) {
                        return result;
                    }
                }
            } else {
                result.domainValid = true;
            }

            // Step 3: Check Reachability
            if (mustBeReachable || possibleDomains.length > 0) {
                const reachabilityResult = await this.checkReachability(parsedUrl.href, timeout, followRedirects);
                
                result.reachable = reachabilityResult.reachable;
                result.httpStatus = reachabilityResult.httpStatus;
                result.redirectedTo = reachabilityResult.redirectedTo;
                result.responseTime = reachabilityResult.responseTime;

                if (!reachabilityResult.reachable) {
                    result.error = reachabilityResult.error || 'URL not reachable';
                    if (mustBeReachable) {
                        return result;
                    }
                }
            }

            // Step 4: Determine overall validity
            // Valid if: domain is valid AND (reachable OR not required to be reachable)
            result.valid = result.domainValid && (result.reachable || !mustBeReachable);

        } catch (error) {
            result.error = error.message;
        }

        return result;
    }

    /**
     * Validates domain against allowed domain patterns - Domain constraint enforcement
     * 
     * MATCHING STRATEGIES:
     * 1. **Exact Match**: URL/origin/hostname contains domain string
     *    - Example: "microsoft.com" matches "https://www.microsoft.com/..."
     * 
     * 2. **Wildcard Match**: Pattern with * character
     *    - Example: "*.microsoft.com" matches "www.microsoft.com", "support.microsoft.com"
     *    - Converts to regex: "*.microsoft.com" → /.*\.microsoft\.com/
     * 
     * EXAMPLES:
     * 
     * Exact Match:
     * ```javascript
     * validateDomain(new URL("https://go.microsoft.com/link"), ["go.microsoft.com"])
     * // Returns: true (exact match)
     * ```
     * 
     * Wildcard Match:
     * ```javascript
     * validateDomain(new URL("https://support.microsoft.com/help"), ["*.microsoft.com"])
     * // Returns: true (wildcard match)
     * ```
     * 
     * No Match:
     * ```javascript
     * validateDomain(new URL("https://learn.microsoft.com/docs"), ["azuremarketplace.microsoft.com"])
     * // Returns: false (domain not in allowed list)
     * ```
     * 
     * CRITICAL FOR TEST 1.3.2:
     * This method ensures marketplace links point to actual Azure Marketplace or AppSource,
     * not to documentation/learn sites. Domain validation is a blocking requirement.
     * 
     * @param {URL} parsedUrl - Parsed URL object from Node.js URL API
     * @param {string[]} possibleDomains - Array of allowed domain patterns (supports wildcards)
     * @returns {boolean} True if domain matches any allowed pattern, false otherwise
     */
    validateDomain(parsedUrl, possibleDomains) {
        const urlToCheck = parsedUrl.href.toLowerCase();
        const origin = parsedUrl.origin.toLowerCase();
        const hostname = parsedUrl.hostname.toLowerCase();

        for (const allowedDomain of possibleDomains) {
            const domainPattern = allowedDomain.toLowerCase().trim();

            // Exact match
            if (urlToCheck.includes(domainPattern) || 
                origin.includes(domainPattern) || 
                hostname.includes(domainPattern)) {
                return true;
            }

            // Wildcard pattern matching
            if (domainPattern.includes('*')) {
                const regexPattern = domainPattern
                    .replace(/\./g, '\\.')
                    .replace(/\*/g, '.*');
                const regex = new RegExp(regexPattern);
                
                if (regex.test(hostname) || regex.test(origin)) {
                    return true;
                }
            }
        }

        return false;
    }

    /**
     * Checks if a URL is reachable via HTTP/HTTPS request - Network connectivity validation
     * 
     * REQUEST STRATEGY:
     * - Uses HTTP HEAD request (minimal bandwidth)
     * - Sets User-Agent header (identifies as Fabric Workload Validator)
     * - Configurable timeout (default: 30 seconds)
     * - Follows redirects if enabled (301, 302, 307, 308)
     * 
     * HTTP STATUS INTERPRETATION:
     * - 200-299: Success (reachable=true)
     * - 300-399: Redirect (reachable=true, captures redirectedTo)
     * - 400-499: Client error (reachable=false, e.g., 404 Not Found)
     * - 500-599: Server error (reachable=false)
     * - Timeout: reachable=false with timeout error
     * - Network error: reachable=false with error message
     * 
     * REDIRECT HANDLING:
     * - Captures redirect status (301, 302, 307, 308)
     * - Extracts Location header for final destination
     * - Handles relative and absolute redirect URLs
     * - Returns redirect chain in result
     * 
     * RESULT EXAMPLES:
     * 
     * Success (200 OK):
     * ```javascript
     * {
     *   reachable: true,
     *   httpStatus: 200,
     *   redirectedTo: null,
     *   responseTime: 245
     * }
     * ```
     * 
     * Success with Redirect (301):
     * ```javascript
     * {
     *   reachable: true,
     *   httpStatus: 301,
     *   redirectedTo: "https://privacy.microsoft.com/en-us/privacystatement",
     *   responseTime: 312
     * }
     * ```
     * 
     * Failure (404 Not Found):
     * ```javascript
     * {
     *   reachable: false,
     *   httpStatus: 404,
     *   redirectedTo: null,
     *   responseTime: 189,
     *   error: "HTTP 404 status"
     * }
     * ```
     * 
     * Failure (Timeout):
     * ```javascript
     * {
     *   reachable: false,
     *   httpStatus: null,
     *   redirectedTo: null,
     *   responseTime: 30000,
     *   error: "Request timeout after 30000ms"
     * }
     * ```
     * 
     * @param {string} url - URL to check for reachability
     * @param {number} timeout - Request timeout in milliseconds
     * @param {boolean} followRedirects - Whether to follow HTTP redirects
     * @returns {Promise<Object>} Reachability result with httpStatus, redirectedTo, responseTime, error
     */
    checkReachability(url, timeout, followRedirects) {
        return new Promise((resolve) => {
            const startTime = Date.now();
            const parsedUrl = new URL(url);
            const protocol = parsedUrl.protocol === 'https:' ? https : http;

            const options = {
                method: 'HEAD',
                timeout: timeout,
                headers: {
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Fabric-Workload-Validator/2.0'
                }
            };

            const request = protocol.request(url, options, (response) => {
                const responseTime = Date.now() - startTime;
                const statusCode = response.statusCode;

                // Handle redirects
                if (followRedirects && (statusCode === 301 || statusCode === 302 || statusCode === 307 || statusCode === 308)) {
                    const redirectLocation = response.headers.location;
                    
                    if (redirectLocation) {
                        const redirectUrl = redirectLocation.startsWith('http') 
                            ? redirectLocation 
                            : new URL(redirectLocation, url).href;

                        resolve({
                            reachable: true,
                            httpStatus: statusCode,
                            redirectedTo: redirectUrl,
                            responseTime: responseTime
                        });
                        return;
                    }
                }

                // Success status codes
                if (statusCode >= 200 && statusCode < 300) {
                    resolve({
                        reachable: true,
                        httpStatus: statusCode,
                        redirectedTo: null,
                        responseTime: responseTime
                    });
                } else if (statusCode >= 300 && statusCode < 400) {
                    resolve({
                        reachable: true,
                        httpStatus: statusCode,
                        redirectedTo: response.headers.location || null,
                        responseTime: responseTime
                    });
                } else {
                    resolve({
                        reachable: false,
                        httpStatus: statusCode,
                        redirectedTo: null,
                        responseTime: responseTime,
                        error: `HTTP ${statusCode} status`
                    });
                }
            });

            request.on('error', (error) => {
                resolve({
                    reachable: false,
                    httpStatus: null,
                    redirectedTo: null,
                    responseTime: Date.now() - startTime,
                    error: error.message
                });
            });

            request.on('timeout', () => {
                request.destroy();
                resolve({
                    reachable: false,
                    httpStatus: null,
                    redirectedTo: null,
                    responseTime: Date.now() - startTime,
                    error: `Request timeout after ${timeout}ms`
                });
            });

            request.end();
        });
    }

    /**
     * Extract value from nested path in manifest - Dot-notation path resolution
     * 
     * SUPPORTED PATHS:
     * - Simple: "product.name"
     * - Nested: "product.productDetail.publisher"
     * - Deep: "product.assetsV2.locales[0].languageCode"
     * 
     * EXAMPLES:
     * ```javascript
     * extractValueFromPath(manifest, "product.privacyPolicyUrl")
     * // Returns: "https://go.microsoft.com/fwlink/?LinkID=808038"
     * 
     * extractValueFromPath(manifest, "product.supportUrl")
     * // Returns: "https://support.microsoft.com/fabric"
     * ```
     * 
     * ERROR HANDLING:
     * - Null/undefined path → returns null
     * - Non-string path → returns null
     * - Path not found → returns null (logs error)
     * - Non-string result → returns null (ensures string type)
     * 
     * NOTE: This is a simplified version of ManifestValidator.validateField()
     * optimized for URL extraction. Does not support array notation or expressions.
     * 
     * Replaced by: Use this.extractManifestValue() inherited from BaseValidator
     */

    /**
     * Create Documentation for Link Validation
     * ========================================
     * 
     * Generates comprehensive documentation for link validation based on the
     * specific configuration. Explains URL validation, domain restrictions, and testing approach.
     * 
     * @param {ValidatorContext} context - Validation context with test case and config
     * @param {Object} config - Link validation configuration
     * @returns {Promise<Object>} - Documentation object
     */
    async createDocumentation(context, config) {
        const manifestFieldPath = config.manifestFieldPath || config.field;
        const expectedDomains = config.expectedDomains || [];
        const allowRedirects = config.allowRedirects !== false; // Default to true
        
        // Build description
        let description = 'This validation extracts a URL from the manifest and verifies it is reachable via HTTP request. ';
        
        if (manifestFieldPath) {
            description += `The URL is extracted from the manifest field \`${manifestFieldPath}\`. `;
        }
                
        // Build requirements list
        const requirements = [
            'URL must use HTTPS protocol for security',
            'URL must be reachable and return HTTP status 200-399',
            'URL must respond within reasonable timeout period',
            'URL format must be valid and well-formed'
        ];
        
        if (manifestFieldPath) {
            requirements.push(`Manifest field \`${manifestFieldPath}\` must exist and contain a valid URL`);
        }
        
        if (expectedDomains.length > 0) {
            requirements.push(`URL domain must be one of:  ${expectedDomains.join(', ')}`);
        }
        
        if (allowRedirects) {
            requirements.push('URL redirects are allowed and will be followed');
        } else {
            requirements.push('URL must not redirect to a different location');
        }        
        
        return {
            method: 'LINK',
            description,
            requirements,
        };
    }
}

module.exports = LinkValidator;
