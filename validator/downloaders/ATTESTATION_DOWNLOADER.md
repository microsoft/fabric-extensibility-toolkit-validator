# AttestationDownloader

## Overview
The `AttestationDownloader` is a specialized downloader for retrieving attestation documents from external URLs with automatic redirect handling. It's designed to download webpage content (HTML, text, or other formats) and track the full redirect chain from the original URL to the final destination.

## Features

✅ **Automatic Redirect Following**
- Handles HTTP 3xx redirects automatically
- Supports up to 10 redirects by default (configurable)
- Tracks complete redirect chain for auditing

✅ **Content Type Support**
- HTML web pages
- Plain text documents
- PDF files (as binary content)
- Any HTTP-accessible content

✅ **Robust Error Handling**
- Timeout protection (30 seconds default)
- HTTP error handling (4xx, 5xx)
- Connection error recovery
- Detailed error messages

✅ **Content Processing**
- Automatic encoding detection (UTF-8, Latin-1, ASCII)
- HTML text extraction capability
- Full content preservation
- Binary content support

## Installation

The `AttestationDownloader` is already included in the validator package with all required dependencies.

```javascript
const { AttestationDownloader } = require('./downloaders');
// or
const AttestationDownloader = require('./downloaders/attestation_downloader');
```

## Basic Usage

### Simple Download
```javascript
const downloader = new AttestationDownloader();

const result = await downloader.download('https://example.com/attestation.html');

if (result.success) {
    console.log('Content:', result.content);
    console.log('Final URL:', result.finalUrl);
    console.log('Status Code:', result.statusCode);
}
```

### Download with Text Extraction
```javascript
const result = await downloader.downloadAndExtractText('https://example.com');

if (result.success) {
    console.log('Raw HTML:', result.content);
    console.log('Plain Text:', result.textContent);
    console.log('Is HTML:', result.isHTML);
}
```

### Custom Configuration
```javascript
const downloader = new AttestationDownloader({
    timeout: 60000,        // 60 seconds timeout
    maxRedirects: 5,       // Max 5 redirects
    userAgent: 'CustomBot/1.0'  // Custom user agent
});
```

## API Reference

### Constructor Options

```javascript
new AttestationDownloader(options)
```

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `timeout` | number | 30000 | Request timeout in milliseconds |
| `maxRedirects` | number | 10 | Maximum number of redirects to follow |
| `userAgent` | string | Chrome/Edge UA | User agent string for requests |

### Methods

#### `download(url)`
Downloads content from a URL with redirect following.

**Parameters:**
- `url` (string) - URL to download

**Returns:** Promise<Object>
```javascript
{
    success: true,              // Download success status
    content: "...",             // Downloaded content as string
    finalUrl: "...",            // Final URL after redirects
    redirectChain: [...],       // Array of all URLs in redirect chain
    statusCode: 200,            // HTTP status code
    contentType: "text/html",   // Content-Type header
    contentLength: 12345,       // Content size in bytes
    headers: {...},             // Response headers
    encoding: "utf8"            // Detected encoding
}
```

**Error Response:**
```javascript
{
    success: false,
    error: "Error message",
    content: null,
    finalUrl: "...",            // Last attempted URL
    redirectChain: [...],       // Partial redirect chain
    statusCode: 404,            // HTTP status if available
    contentType: "..."          // Content type if available
}
```

#### `downloadAndExtractText(url)`
Downloads content and extracts plain text from HTML.

**Parameters:**
- `url` (string) - URL to download

**Returns:** Promise<Object>
```javascript
{
    // All properties from download() plus:
    textContent: "...",         // Extracted plain text (if HTML)
    isHTML: true                // Whether content is HTML
}
```

#### `getRedirectInfo()`
Gets detailed redirect chain information.

**Returns:** Array<Object>
```javascript
[
    { step: 0, url: "https://...", isFinal: false },
    { step: 1, url: "https://...", isFinal: false },
    { step: 2, url: "https://...", isFinal: true }
]
```

### Static Methods

#### `AttestationDownloader.isHTML(content)`
Checks if content is HTML.

**Parameters:**
- `content` (string) - Content to check

**Returns:** boolean

#### `AttestationDownloader.extractTextFromHTML(html)`
Extracts plain text from HTML content.

**Parameters:**
- `html` (string) - HTML content

**Returns:** string - Plain text with tags removed

## Real-World Examples

### Example 1: Download Microsoft Terms of Service
```javascript
const downloader = new AttestationDownloader();

const result = await downloader.download(
    'https://go.microsoft.com/fwlink/?LinkID=808038'
);

if (result.success) {
    console.log(`Downloaded from: ${result.finalUrl}`);
    console.log(`Followed ${result.redirectChain.length - 1} redirects`);
    console.log(`Content size: ${result.contentLength} bytes`);
    
    // Save content
    fs.writeFileSync('terms.html', result.content);
}
```

### Example 2: Verify Attestation Document Accessibility
```javascript
async function verifyAttestation(url) {
    const downloader = new AttestationDownloader({ timeout: 15000 });
    const result = await downloader.download(url);
    
    return {
        accessible: result.success,
        statusCode: result.statusCode,
        finalUrl: result.finalUrl,
        redirectCount: result.redirectChain.length - 1,
        contentSize: result.contentLength,
        error: result.error
    };
}

const verification = await verifyAttestation(
    'https://example.com/attestation.pdf'
);
```

### Example 3: Download and Parse Attestation
```javascript
const result = await downloader.downloadAndExtractText(
    'https://example.com/attestation.html'
);

if (result.success && result.isHTML) {
    // Check for required terms in attestation
    const requiredTerms = ['compliance', 'certification', 'verified'];
    const text = result.textContent.toLowerCase();
    
    const findings = requiredTerms.map(term => ({
        term,
        found: text.includes(term)
    }));
    
    console.log('Attestation verification:', findings);
}
```

### Example 4: Handle Multiple Attestations
```javascript
async function downloadAttestations(urls) {
    const downloader = new AttestationDownloader();
    const results = [];
    
    for (const url of urls) {
        try {
            const result = await downloader.download(url);
            results.push({
                url,
                success: result.success,
                finalUrl: result.finalUrl,
                size: result.contentLength
            });
        } catch (error) {
            results.push({
                url,
                success: false,
                error: error.message
            });
        }
    }
    
    return results;
}

const attestationUrls = [
    'https://example.com/terms.html',
    'https://example.com/privacy.html',
    'https://example.com/compliance.html'
];

const results = await downloadAttestations(attestationUrls);
```

## Test Results

The `AttestationDownloader` has been tested with:

✅ **Direct URLs** (no redirects)
- Successfully downloads content
- Preserves original URL

✅ **Short URLs with Redirects** (go.microsoft.com links)
- Follows redirect chains correctly
- Tracks all intermediate URLs
- Arrives at final destination

✅ **Multi-Redirect Chains**
- Handles multiple consecutive redirects
- Stops at final destination
- Prevents infinite redirect loops

✅ **Different Content Types**
- HTML web pages: ✓
- Plain text: ✓
- Binary content: ✓

## Integration with Validators

### Using in Attestation Validator
```javascript
const AttestationDownloader = require('../downloaders/attestation_downloader');

class AttestationValidator extends BaseValidator {
    async validateTest(testCase, manifest) {
        const attestationUrl = manifest.product.attestationUrl;
        
        const downloader = new AttestationDownloader();
        const result = await downloader.download(attestationUrl);
        
        if (!result.success) {
            return {
                status: 'FAIL',
                finding: `Attestation URL not accessible: ${result.error}`,
                actionRequired: 'Ensure attestation URL is valid and accessible'
            };
        }
        
        if (result.statusCode !== 200) {
            return {
                status: 'FAIL',
                finding: `Attestation URL returned status ${result.statusCode}`,
                actionRequired: 'Fix attestation URL'
            };
        }
        
        return {
            status: 'PASS',
            finding: `Attestation accessible at ${result.finalUrl}`,
            extractedValue: `Size: ${result.contentLength} bytes`
        };
    }
}
```

## Error Handling

### Common Errors and Solutions

| Error | Cause | Solution |
|-------|-------|----------|
| `Request timeout` | Server not responding | Increase timeout value |
| `Too many redirects` | Redirect loop | Check URL, increase maxRedirects |
| `HTTP 404` | URL not found | Verify URL is correct |
| `HTTP 403/401` | Access denied | Check if authentication required |
| `Request error: ENOTFOUND` | DNS resolution failed | Verify domain name |
| `Request error: ECONNREFUSED` | Connection refused | Server may be down |

### Example Error Handling
```javascript
try {
    const result = await downloader.download(url);
    
    if (!result.success) {
        console.error(`Download failed: ${result.error}`);
        console.error(`Last attempted URL: ${result.finalUrl}`);
        console.error(`Redirect chain:`, result.redirectChain);
    }
} catch (error) {
    console.error(`Unexpected error: ${error.message}`);
}
```

## Performance Considerations

- **Timeout**: Default 30s works for most documents; increase for larger files
- **Memory**: Content stored in memory; consider streaming for very large files
- **Rate Limiting**: Add delays between requests when downloading multiple documents
- **Caching**: Implement caching layer for frequently accessed documents

## Security Notes

- ✅ Uses standard Node.js `http`/`https` modules (no external dependencies)
- ✅ Follows redirects safely with maximum limit
- ✅ Times out stalled connections
- ⚠️ Downloads any content type - validate before processing
- ⚠️ No authentication handling - assumes public URLs

## Testing

Run the test suite:
```bash
node validator/test_attestation_downloader.js
```

This tests:
- Direct URL downloads
- Redirect following
- Text extraction
- Error handling

## Future Enhancements

Potential improvements:
- [ ] Stream large files to disk instead of memory
- [ ] Support for authentication (Bearer tokens, Basic Auth)
- [ ] Advanced HTML parsing with cheerio
- [ ] Retry logic for failed requests
- [ ] Request caching layer
- [ ] Progress callbacks for large downloads
- [ ] Support for custom headers
- [ ] Proxy support

## License

Part of the Microsoft Fabric Workload Validation Framework.
