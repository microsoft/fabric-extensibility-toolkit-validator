# AttestationDownloader - Quick Summary

## What It Does
Downloads attestation documents from URLs with automatic redirect handling and returns the webpage content.

## Key Features
✅ Follows HTTP redirects automatically  
✅ Tracks complete redirect chain  
✅ Downloads HTML, text, PDF, or any HTTP content  
✅ Extracts plain text from HTML  
✅ Robust error handling with timeouts  
✅ Automatic character encoding detection  

## Basic Usage

```javascript
const AttestationDownloader = require('./downloaders/attestation_downloader');

const downloader = new AttestationDownloader();
const result = await downloader.download('https://example.com/attestation.html');

if (result.success) {
    console.log('Content:', result.content);
    console.log('Final URL:', result.finalUrl);
    console.log('Redirects:', result.redirectChain.length - 1);
}
```

## Result Object

```javascript
{
    success: true,                  // Success status
    content: "...",                 // Downloaded content
    finalUrl: "...",                // Final URL after redirects
    redirectChain: [...],           // All URLs in redirect chain
    statusCode: 200,                // HTTP status code
    contentType: "text/html",       // Content type
    contentLength: 12345,           // Size in bytes
    headers: {...},                 // Response headers
    encoding: "utf8"                // Detected encoding
}
```

## Test Results

All tests passing! ✅

**Test 1: Direct URL (no redirects)**
- ✅ Downloaded 106,747 bytes from Microsoft Learn
- ✅ Status 200, Content-Type: text/html
- ✅ No redirects, HTML detected

**Test 2: Short URL with redirects**
- ✅ Followed 2 redirects from go.microsoft.com
- ✅ go.microsoft.com → privacy.microsoft.com → www.microsoft.com
- ✅ Downloaded 483,936 bytes
- ✅ Final destination reached correctly

**Test 3: Text extraction**
- ✅ Downloaded and extracted plain text from HTML
- ✅ Raw: 188,379 chars → Plain text: 4,906 chars
- ✅ All HTML tags removed successfully

## Configuration Options

```javascript
new AttestationDownloader({
    timeout: 30000,        // Request timeout (ms)
    maxRedirects: 10,      // Max redirects to follow
    userAgent: '...'       // Custom user agent
})
```

## Files Created

1. **attestation_downloader.js** - Main downloader class
2. **index.js** - Updated to export AttestationDownloader
3. **test_attestation_downloader.js** - Test suite
4. **ATTESTATION_DOWNLOADER.md** - Complete documentation

## Ready to Use!

The AttestationDownloader is fully implemented, tested, and ready for integration with the attestation validator.
