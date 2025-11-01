/**
 * Attestation Downloader
 * Downloads attestation documents from external URLs with redirect handling
 * 
 * This downloader:
 * - Follows HTTP redirects automatically
 * - Downloads webpage content (HTML, PDF, or text)
 * - Extracts text from PDF documents
 * - Returns the final URL after all redirects
 * - Handles various content types
 * - Provides detailed status information
 */

const https = require('https');
const http = require('http');
const { URL } = require('url');
const pdf = require('pdf-parse');

class AttestationDownloader {
    constructor(options = {}) {
        this.options = {
            timeout: 30000, // 30 seconds
            maxRedirects: 10,
            userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Edg/120.0.0.0',
            ...options
        };
        
        this.redirectChain = [];
        this.statusCode = null;
        this.contentType = null;
        this.finalUrl = null;
    }

    /**
     * Download content from URL with redirect following
     * @param {string} url - URL to download
     * @returns {Promise<Object>} Download result with content, finalUrl, redirectChain, etc.
     */
    async download(url) {
        this.redirectChain = [url];
        this.statusCode = null;
        this.contentType = null;
        this.finalUrl = url;

        try {
            console.log(`\n📥 Downloading attestation from: ${url}`);
            
            const result = await this._followRedirects(url, 0);
            
            console.log(`✅ Download complete`);
            console.log(`   Final URL: ${this.finalUrl}`);
            console.log(`   Status Code: ${this.statusCode}`);
            console.log(`   Content Type: ${this.contentType}`);
            console.log(`   Redirects: ${this.redirectChain.length - 1}`);
            console.log(`   Content Size: ${result.content.length} bytes`);

            return {
                success: true,
                content: result.content,
                buffer: result.buffer, // Include raw buffer for PDF parsing
                finalUrl: this.finalUrl,
                redirectChain: this.redirectChain,
                statusCode: this.statusCode,
                contentType: this.contentType,
                contentLength: result.content.length,
                headers: result.headers,
                encoding: result.encoding
            };

        } catch (error) {
            console.error(`❌ Download failed: ${error.message}`);
            
            return {
                success: false,
                error: error.message,
                content: null,
                finalUrl: this.finalUrl,
                redirectChain: this.redirectChain,
                statusCode: this.statusCode,
                contentType: this.contentType
            };
        }
    }

    /**
     * Follow redirects recursively
     * @private
     * @param {string} url - Current URL
     * @param {number} redirectCount - Current redirect depth
     * @returns {Promise<Object>} Content and metadata
     */
    async _followRedirects(url, redirectCount) {
        if (redirectCount >= this.options.maxRedirects) {
            throw new Error(`Too many redirects (max: ${this.options.maxRedirects})`);
        }

        return new Promise((resolve, reject) => {
            const parsedUrl = new URL(url);
            const protocol = parsedUrl.protocol === 'https:' ? https : http;

            const requestOptions = {
                hostname: parsedUrl.hostname,
                port: parsedUrl.port,
                path: parsedUrl.pathname + parsedUrl.search,
                method: 'GET',
                headers: {
                    'User-Agent': this.options.userAgent,
                    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
                    'Accept-Language': 'en-US,en;q=0.9',
                    'Accept-Encoding': 'identity', // Don't use compression for simplicity
                    'Connection': 'keep-alive',
                    'Upgrade-Insecure-Requests': '1'
                },
                timeout: this.options.timeout
            };

            const req = protocol.request(requestOptions, (res) => {
                this.statusCode = res.statusCode;
                this.contentType = res.headers['content-type'] || 'unknown';

                // Handle redirects (3xx status codes)
                if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
                    const redirectUrl = this._resolveRedirectUrl(url, res.headers.location);
                    
                    console.log(`   🔄 Redirect ${redirectCount + 1}: ${res.statusCode} → ${redirectUrl}`);
                    
                    this.redirectChain.push(redirectUrl);
                    this.finalUrl = redirectUrl;

                    // Recursively follow the redirect
                    this._followRedirects(redirectUrl, redirectCount + 1)
                        .then(resolve)
                        .catch(reject);
                    
                    // Consume response body to free up socket
                    res.resume();
                    return;
                }

                // Handle success (2xx status codes)
                if (res.statusCode >= 200 && res.statusCode < 300) {
                    const chunks = [];
                    
                    res.on('data', (chunk) => {
                        chunks.push(chunk);
                    });

                    res.on('end', () => {
                        const buffer = Buffer.concat(chunks);
                        const encoding = this._detectEncoding(res.headers);
                        const content = buffer.toString(encoding);

                        resolve({
                            content,
                            headers: res.headers,
                            encoding,
                            buffer
                        });
                    });

                    res.on('error', (error) => {
                        reject(new Error(`Response error: ${error.message}`));
                    });

                    return;
                }

                // Handle client/server errors (4xx, 5xx)
                res.resume(); // Consume response body
                reject(new Error(`HTTP ${res.statusCode}: ${res.statusMessage}`));
            });

            req.on('timeout', () => {
                req.destroy();
                reject(new Error(`Request timeout after ${this.options.timeout}ms`));
            });

            req.on('error', (error) => {
                reject(new Error(`Request error: ${error.message}`));
            });

            req.end();
        });
    }

    /**
     * Resolve redirect URL (handle relative and absolute URLs)
     * @private
     * @param {string} baseUrl - Current URL
     * @param {string} location - Location header value
     * @returns {string} Resolved absolute URL
     */
    _resolveRedirectUrl(baseUrl, location) {
        try {
            // If location is absolute URL, use it directly
            if (location.startsWith('http://') || location.startsWith('https://')) {
                return location;
            }

            // Otherwise, resolve relative to base URL
            const base = new URL(baseUrl);
            const resolved = new URL(location, base);
            return resolved.href;
        } catch (error) {
            // Fallback: if URL parsing fails, try to construct manually
            if (location.startsWith('/')) {
                const base = new URL(baseUrl);
                return `${base.protocol}//${base.host}${location}`;
            }
            return location;
        }
    }

    /**
     * Detect character encoding from headers
     * @private
     * @param {Object} headers - Response headers
     * @returns {string} Encoding (default: utf8)
     */
    _detectEncoding(headers) {
        const contentType = headers['content-type'] || '';
        
        // Check for charset in Content-Type header
        const charsetMatch = contentType.match(/charset=([^\s;]+)/i);
        if (charsetMatch) {
            const charset = charsetMatch[1].toLowerCase();
            // Normalize common charset names
            if (charset === 'utf-8' || charset === 'utf8') return 'utf8';
            if (charset === 'iso-8859-1' || charset === 'latin1') return 'latin1';
            if (charset === 'ascii') return 'ascii';
            return charset;
        }

        // Default to UTF-8
        return 'utf8';
    }

    /**
     * Get redirect chain information
     * @returns {Array<Object>} Array of redirect steps
     */
    getRedirectInfo() {
        return this.redirectChain.map((url, index) => ({
            step: index,
            url: url,
            isFinal: index === this.redirectChain.length - 1
        }));
    }

    /**
     * Check if content appears to be HTML
     * @param {string} content - Content to check
     * @returns {boolean} True if content is HTML
     */
    static isHTML(content) {
        if (!content || typeof content !== 'string') return false;
        
        const htmlPattern = /<(!DOCTYPE html|html|head|body|div|p|span|a|script|style)/i;
        return htmlPattern.test(content.substring(0, 1000)); // Check first 1000 chars
    }

    /**
     * Check if content appears to be PDF
     * @param {Buffer|string} content - Content to check
     * @returns {boolean} True if content is PDF
     */
    static isPDF(content) {
        if (!content) return false;
        
        // Check for PDF magic bytes (%PDF-)
        if (Buffer.isBuffer(content)) {
            return content.slice(0, 5).toString('ascii') === '%PDF-';
        }
        
        // Check string content
        if (typeof content === 'string') {
            return content.startsWith('%PDF-');
        }
        
        return false;
    }

    /**
     * Check if content type indicates PDF
     * @param {string} contentType - Content-Type header value
     * @returns {boolean} True if content type is PDF
     */
    static isPDFContentType(contentType) {
        if (!contentType) return false;
        return contentType.toLowerCase().includes('application/pdf');
    }

    /**
     * Extract text content from HTML
     * @param {string} html - HTML content
     * @returns {string} Plain text content
     */
    static extractTextFromHTML(html) {
        if (!html) return '';
        
        // Simple HTML tag removal (for basic text extraction)
        // For more sophisticated parsing, consider using a library like 'cheerio'
        return html
            .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '') // Remove scripts
            .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')   // Remove styles
            .replace(/<[^>]+>/g, '')                           // Remove all tags
            .replace(/\s+/g, ' ')                              // Normalize whitespace
            .trim();
    }

    /**
     * Extract text content from PDF
     * @param {Buffer} pdfBuffer - PDF content as buffer
     * @returns {Promise<Object>} PDF metadata and text content
     */
    static async extractTextFromPDF(pdfBuffer) {
        if (!pdfBuffer || !Buffer.isBuffer(pdfBuffer)) {
            throw new Error('PDF content must be a Buffer');
        }

        try {
            const data = await pdf(pdfBuffer);
            
            return {
                text: data.text || '',
                pages: data.numpages || 0,
                info: data.info || {},
                metadata: data.metadata || null,
                version: data.version || 'unknown'
            };
        } catch (error) {
            throw new Error(`PDF parsing failed: ${error.message}`);
        }
    }

    /**
     * Download and extract text content (handles HTML, PDF, and plain text)
     * @param {string} url - URL to download
     * @returns {Promise<Object>} Result with text content
     */
    async downloadAndExtractText(url) {
        const result = await this.download(url);
        
        if (result.success && result.content) {
            // Check if content is PDF
            const isPDF = AttestationDownloader.isPDF(result.buffer || result.content) || 
                         AttestationDownloader.isPDFContentType(result.contentType);
            
            if (isPDF) {
                try {
                    console.log('   📄 Detected PDF document, extracting text...');
                    const pdfData = await AttestationDownloader.extractTextFromPDF(result.buffer);
                    
                    result.textContent = pdfData.text;
                    result.isPDF = true;
                    result.isHTML = false;
                    result.pdfMetadata = {
                        pages: pdfData.pages,
                        info: pdfData.info,
                        version: pdfData.version
                    };
                    
                    console.log(`   ✅ Extracted ${pdfData.text.length} characters from ${pdfData.pages} pages`);
                } catch (pdfError) {
                    console.warn(`   ⚠️  PDF extraction failed: ${pdfError.message}`);
                    result.textContent = '';
                    result.isPDF = true;
                    result.isHTML = false;
                    result.pdfError = pdfError.message;
                }
            } else {
                // Check if content is HTML
                const isHTML = AttestationDownloader.isHTML(result.content);
                
                if (isHTML) {
                    console.log('   📝 Detected HTML document, extracting text...');
                    result.textContent = AttestationDownloader.extractTextFromHTML(result.content);
                    result.isHTML = true;
                    result.isPDF = false;
                    console.log(`   ✅ Extracted ${result.textContent.length} characters from HTML`);
                } else {
                    console.log('   📄 Plain text document');
                    result.textContent = result.content;
                    result.isHTML = false;
                    result.isPDF = false;
                }
            }
        }
        
        return result;
    }
}

module.exports = AttestationDownloader;
