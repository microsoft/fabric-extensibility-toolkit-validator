# Validator Architecture Documentation

**Last Updated:** October 18, 2025  
**Status:** ✅ Production Ready - Clean, Documented, Single Browser Management Approach

## Table of Contents

1. [Overview](#overview)
2. [Architecture](#architecture)
3. [Validator Hierarchy](#validator-hierarchy)
4. [Browser Management](#browser-management)
5. [Validation Lifecycle](#validation-lifecycle)
6. [Validator Reference](#validator-reference)
7. [Usage Examples](#usage-examples)
8. [Best Practices](#best-practices)

---

## Overview

The validator system provides automated and interactive validation of Microsoft Fabric workloads against certification requirements. It uses a modular, extensible architecture with a unified browser management system.

### Key Features

- **Modular Design**: Each validator type handles specific validation methods
- **Unified Browser Management**: Single Puppeteer-based approach for all interactive validators
- **Test Case Driven**: Validates against JSON specifications from `_spec/` folder
- **Evidence Collection**: Captures detailed findings, actions, and extracted values
- **Status Aggregation**: Method results roll up to test-level status
- **Re-validation Support**: Skip passed tests or re-validate existing results

### Validation Methods

| Method | Validator | Type | Description |
|--------|-----------|------|-------------|
| `MANIFEST` | ManifestValidator | Automated | Validates manifest field values |
| `LINK` | LinkValidator | Automated | Validates URL reachability and domains |
| `IMAGE` | ImageValidator | Automated | Validates single image dimensions/types |
| `IMAGES` | ImagesValidator | Automated | Validates multiple images (arrays) |
| `MANUAL` | ManualValidator | Interactive | Human verification with prompts |
| `UX` | UXValidator | Hybrid | Automated CSS/XPath + visual validation |
| `ATTESTATION` | AttestationValidator | Automated | Document content verification |

---

## Architecture

### Component Structure

```
validator/
├── validators/                      # Validator implementations
│   ├── base_validator.js           # ✅ Abstract base for all validators
│   ├── interactive_base_validator.js  # ✅ Base for browser-based validators
│   ├── manual_validator.js         # ✅ Interactive manual testing
│   ├── ux_validator.js             # Automated UX validation
│   ├── attestation_validator.js    # Attestation document validation
│   ├── manifest_validator.js       # Manifest field validation
│   ├── link_validator.js           # URL validation
│   ├── image_validator.js          # Single image validation
│   ├── images_validator.js         # Multiple image validation
│   ├── manifest_image_assets_validator.js  # Manifest image reference validation
│   └── test_status.js              # Status constants and utilities
├── orchestrators/                   # Validation orchestration
│   ├── validation_engine.js        # Executes validators
│   ├── validation_context.js       # Data management
│   └── manifest_parser.js          # Manifest parsing
└── _spec/                          # Test specifications
    ├── Testcases_Workload.json     # Workload-level tests
    └── Testcases_Item.json         # Item-level tests

```

### Data Flow

```
Test Specification (JSON)
    ↓
ValidationEngine
    ↓
Validator.validate()
    ↓
Validator.performValidation()  ← Implementation-specific logic
    ↓
Result Object (status, finding, evidence)
    ↓
Test Case Updated (validation.methods[method].result)
    ↓
Test Status Aggregated (testCase.status)
    ↓
Report Generated (MD/HTML/PDF)
```

---

## Validator Hierarchy

### Inheritance Structure

```
BaseValidator (base_validator.js)
├─> ManifestValidator
├─> LinkValidator
├─> ImageValidator
│   └─> ImagesValidator
├─> AttestationValidator
├─> ManifestImageAssetsValidator
└─> InteractiveBaseValidator (interactive_base_validator.js)
    ├─> ManualValidator
    ├─> UXValidator
    └─> AttestationValidator (uses both bases)
```

### Base Classes

#### BaseValidator

**Purpose**: Abstract base class for all validators

**Key Responsibilities**:
- Validation lifecycle management (validate → performValidation → writeResult)
- Result writing to test case objects
- Status aggregation (method results → test status)
- Batch validation with skip-passed optimization
- Error handling and logging

**Key Methods**:
- `validate(context, testCase, options)` - Validate single test case
- `performValidation(context, config)` - **ABSTRACT** - Implement in subclasses
- `validateBatch(context, testCases, options)` - Batch validation
- `initialize(context)` - Optional setup hook
- `cleanup()` - Optional cleanup hook
- `writeResult(testCase, method, result)` - Write result to test case
- `updateTestStatus(testCase)` - Aggregate method results to test status

**Properties**:
- `method` - Validation method name (e.g., 'MANIFEST', 'LINK')
- `isInteractive` - Whether validator requires user interaction
- `validatorName` - Class name for logging

#### InteractiveBaseValidator

**Purpose**: Base class for validators requiring browser interaction

**Extends**: BaseValidator

**Key Responsibilities**:
- Unified Puppeteer browser management
- Browser connection strategies (connect vs launch)
- Browser lifecycle tracking (launchedBrowser flag)
- URL and iframe caching for performance
- Connection validation and recovery
- Interactive prompt infrastructure

**Key Methods**:
- `_connectToExistingBrowser()` - Connect to Edge on port 9222 (preferred)
- `_launchBrowserWithAuth()` - Launch new Edge with persistent profile
- `_navigateToURL(url, waitFor)` - Navigate with caching
- `_findAndEnterIframe(itemName)` - Locate and access iframe
- `promptValidation(context)` - Interactive validation prompt
- `cleanup()` - Close or disconnect browser based on launchedBrowser flag

**Properties**:
- `browser` - Puppeteer browser instance
- `page` - Current page/tab
- `cachedTargetURL` - Last navigated URL (avoid reloads)
- `cachedIframe` - Last accessed iframe
- `launchedBrowser` - true if we launched, false if connected
- `debugPort` - Remote debugging port (default: 9222)
- `useExistingBrowser` - Try connecting first (default: true)

---

## Browser Management

### Unified Approach ✅

**Status**: All obsolete methods removed. Single Puppeteer-based approach.

### Connection Strategies

#### Strategy 1: Connect to Existing Browser (Preferred)

**Command**: `msedge --remote-debugging-port=9222`

**Advantages**:
- ✅ Preserves existing authentication
- ✅ Faster startup (no browser launch)
- ✅ Allows manual navigation/inspection
- ✅ Browser persists after validation

**Implementation**:
```javascript
await this._connectToExistingBrowser();
this.launchedBrowser = false; // Mark as connected
```

**Cleanup**:
```javascript
this.browser.disconnect(); // Disconnect only, browser stays open
```

#### Strategy 2: Launch New Browser (Fallback)

**Use Case**: Existing browser not available or connection fails

**Advantages**:
- ✅ More reliable (always works)
- ✅ Persistent authentication (user data directory)
- ✅ Automatic cleanup

**Implementation**:
```javascript
await this._launchBrowserWithAuth();
this.launchedBrowser = true; // Mark as launched
```

**Cleanup**:
```javascript
await this.browser.close(); // Close completely
```

### Browser Lifecycle

```
┌─────────────────┐
│   initialize()  │
└────────┬────────┘
         │
         ├─> Try connect to existing (useExistingBrowser=true)
         │   ├─ Success → launchedBrowser=false
         │   └─ Fail → Launch new → launchedBrowser=true
         │
         ├─ Force launch (useExistingBrowser=false)
         │   └─ launchedBrowser=true
         │
         v
┌─────────────────┐
│  Navigate/Test  │
└────────┬────────┘
         │
         v
┌─────────────────┐
│    cleanup()    │
└────────┬────────┘
         │
         ├─ if (launchedBrowser === true)
         │   └─> browser.close() ← Close browser
         │
         └─ if (launchedBrowser === false)
             └─> browser.disconnect() ← Disconnect only
```

### URL Caching (Performance Optimization)

**Problem**: Unnecessary page reloads slow down validation

**Solution**: URL caching in UX validator

```javascript
// Check if URL changed before navigating
if (this.cachedTargetURL !== targetURL) {
    await this._navigateToURL(targetURL);
    this.cachedTargetURL = targetURL;
} else {
    console.log('   ⚡ Using cached page (URL unchanged)');
}
```

**Benefits**:
- ⚡ Faster validation (skip navigation)
- 🔒 Maintains page state
- ✅ Only reloads when necessary

---

## Validation Lifecycle

### Full Validation Flow

```
1. ValidationEngine.executeValidators()
   ↓
2. Validator.initialize(context)         ← Setup (browser, downloads, etc.)
   ↓
3. Validator.validateBatch(context, testCases, options)
   ↓
   ┌─────────────────────────────────────┐
   │  For each test case:                │
   │                                     │
   │  4. Validator.validate(context, testCase, options)
   │     ↓
   │  5. Check if should skip:
   │     • Already passed (skipPassedTests=true)
   │     • Interactive (skipInteractiveTests=true)
   │     ↓
   │  6. Extract method config from test case
   │     ↓
   │  7. Validator.performValidation(context, config)  ← Core logic
   │     ↓
   │  8. Return result object:
   │     {
   │       status: 'PASS'|'FAIL'|'WARNING'|'PENDING',
   │       finding: 'Description',
   │       actionRequired: 'Fix needed',
   │       extractedValue: 'manifest_value',
   │       evidence: {}
   │     }
   │     ↓
   │  9. Validator.writeResult(testCase, method, result)
   │     ↓
   │  10. Validator.updateTestStatus(testCase)
   │      • FAIL if any method fails
   │      • WARNING if any method warns
   │      • PASS if all methods pass
   │      • PENDING otherwise
   └─────────────────────────────────────┘
   ↓
11. Validator.cleanup()                  ← Release resources
    ↓
12. Return to ValidationEngine
```

### Test Case Structure

```json
{
  "testNumber": "1.1.1",
  "name": "Workload Name",
  "description": "Workload name must be descriptive",
  "requirement": {
    "Preview": { "required": true },
    "GeneralAvailability": { "required": true }
  },
  "validation": {
    "methods": {
      "MANIFEST": {
        "config": {
          "field": "product.name",
          "minLength": 3,
          "maxLength": 50
        },
        "result": {
          "status": "PASS",
          "findings": ["Name is descriptive and within length limits"],
          "extractedValue": "My Fabric Workload",
          "validatedBy": "ManifestValidator",
          "timestamp": "2025-10-18T10:30:00Z"
        }
      }
    }
  },
  "status": "PASS"
}
```

### Result Status Values

| Status | Icon | Meaning | Aggregation Impact |
|--------|------|---------|-------------------|
| `PASS` | ✅ | Test passed | If all methods PASS → test PASS |
| `FAIL` | ❌ | Test failed (blocking) | If any method FAIL → test FAIL |
| `WARNING` | ⚠️ | Issue found (non-blocking) | If any method WARNING → test WARNING |
| `PENDING` | ⏳ | Not validated yet | If not all methods complete → test PENDING |
| `ERROR` | 💥 | Validation error | Same as FAIL |
| `IGNORED` | ⏭️ | Test skipped (optional) | Not counted |

---

## Validator Reference

### ManifestValidator

**Method**: `MANIFEST_VALIDATOR`  
**Type**: Automated  
**Purpose**: Validates Microsoft Fabric workload manifest fields using flexible path expressions

**Configuration**:
```json
{
  "field": "product.displayName",
  "required": true,
  "isAssetLocal": true,
  "fieldCheckEqual": "product.productDetail.displayName",
  "valueCheckEqual": "Expected Value"
}
```

**Key Features**:
- ✅ **Flexible Field Path Resolution**: Supports dot notation, array notation, JavaScript expressions
- ✅ **Locale Translation Lookups**: Resolves locale keys to translated values (isAssetLocal=true)
- ✅ **Deep Equality Comparison**: Compares complex objects/arrays for field equality
- ✅ **Item-Specific Validation**: Resolves {{itemName}} placeholders for artifact validation
- ✅ **Multiple Comparison Modes**: Field-to-field (fieldCheckEqual) or field-to-value (valueCheckEqual)
- ✅ **Smart Value Handling**: Truncates long strings/objects for display (500 char limit)

**Supported Field Path Formats**:

1. **Dot Notation**: `"product.displayName"`
   - Simple nested object navigation
   - Example: Returns "My Workload Display Name"

2. **Array Notation**: `"cards[].icon.name"`
   - Validates field in ALL array items
   - Example: Returns "5/5 items have valid icon.name"

3. **JavaScript Expression**: `"artifacts.find(a => a.name === '{{itemName}}').displayName"`
   - Evaluates complex expressions with .find(), .filter(), .map()
   - Resolves {{itemName}} from context
   - Example: Returns specific artifact's displayName

**Configuration Options**:
- `field` (string, required): Manifest field path to validate
- `required` (boolean): Field must exist and have non-empty value
- `isAssetLocal` (boolean): Field contains locale key requiring translation lookup
- `fieldCheckEqual` (string): Another field path to compare for equality
- `valueCheckEqual` (any): Expected value to compare against
- `type` (string): "Item" for item-specific validation
- `itemName` (string): Specific item name for expression resolution

**Locale Translation Example**:
```json
{
  "field": "product.displayName",
  "isAssetLocal": true,
  "required": true
}
```
- Field value: `"displayName.locale.key"`
- Resolves to: `product.assetsV2.locales[].translations["displayName.locale.key"]`
- Result: `"My Workload Display Name"`

**Field Equality Example**:
```json
{
  "field": "product.publisherId",
  "fieldCheckEqual": "product.productDetail.publisher",
  "required": true
}
```
- Validates both fields exist and match exactly
- Returns FAIL if values differ with detailed comparison

**How It Works**:
1. Initialize: Loads and caches manifest from ValidationContext
2. Extract: Retrieves field value using flexible path resolution
3. Translate: Resolves locale keys if isAssetLocal=true
4. Validate: Checks existence, emptiness, comparisons
5. Result: Returns status with extracted value and action guidance

**Example Tests**:
- Test 1.1.1: Workload display name (with locale translation)
- Test 1.1.5: Publisher ID equality check
- Test 2.2.1: Item-specific artifact displayName validation
- Test 3.1.1: Icon reference field validation

**Error Handling**:
- Missing manifest → FAIL with "No manifest available for validation"
- Missing field (required) → FAIL with "Required field not found"
- Missing field (optional) → PASS with "Optional field not found (acceptable)"
- Empty value (required) → WARNING with "Required field exists but has no value"
- Translation not found → WARNING with "Translation not found in locales"
- Field mismatch → FAIL with detailed comparison showing both values

---

### LinkValidator

**Method**: `LINK_VALIDATOR`  
**Type**: Automated  
**Purpose**: Validates URL links from manifest for reachability, HTTPS requirements, and domain constraints

**Configuration**:
```json
{
  "field": "product.privacyPolicyUrl",
  "requireHttps": true,
  "expectedDomains": ["go.microsoft.com", "microsoft.com"],
  "timeout": 30000,
  "retries": 2
}
```

**Key Features**:
- ✅ **Retry Logic**: Exponential backoff (1s, 2s delays) for transient network issues
- ✅ **Redirect Following**: Captures full redirect chain and final destination
- ✅ **Domain Validation**: Supports exact match and wildcard patterns (*.microsoft.com)
- ✅ **HTTPS Enforcement**: Validates protocol requirement for secure URLs
- ✅ **Response Time Tracking**: Millisecond-precision timing for performance analysis
- ✅ **HTTP Status Validation**: Comprehensive 2xx/3xx/4xx/5xx handling
- ✅ **User-Agent Identification**: Custom header identifies requests as Fabric Workload Validator

**Configuration Options**:
- `field` (string, required): Manifest field path to extract URL (dot notation)
- `requireHttps` (boolean): Enforce HTTPS protocol (default: false)
- `expectedDomains` (string[]): List of allowed domains/hostnames (supports wildcards)
- `timeout` (number): Request timeout in milliseconds (default: 30000)
- `retries` (number): Number of retry attempts (default: 2 = 3 total attempts)

**How It Works**:
1. **Extract URL**: Gets URL from manifest using config.field path
2. **Validate Protocol**: Checks HTTPS requirement if configured
3. **Validate Domain**: Compares domain against allowed list (if configured)
4. **Check Reachability**: Sends HTTP HEAD request with retry logic
5. **Follow Redirects**: Captures redirect chain (301, 302, 307, 308)
6. **Validate Status**: Returns PASS for 2xx/3xx, FAIL for 4xx/5xx
7. **Report**: Returns detailed result with HTTP status, response time, redirects

**Validation Checks**:

1. **URL Exists in Manifest**
   - Extracts URL from manifest field path
   - FAIL if field not found or empty

2. **HTTPS Protocol (if requireHttps=true)**
   - Validates URL starts with "https://"
   - FAIL if HTTP or other protocol

3. **Domain Validation (if expectedDomains configured)**
   - Extracts domain from URL
   - Compares against allowed domains
   - Supports wildcard patterns (e.g., "*.microsoft.com")
   - FAIL if domain not in allowed list
   - **CRITICAL for Test 1.3.2**: Ensures marketplace links go to actual marketplace, not docs/learn sites

4. **URL Reachability**
   - HTTP HEAD request to minimize bandwidth
   - Retry logic: 3 attempts with exponential backoff (immediate, +1s, +2s)
   - Validates HTTP status (200-399 = success)
   - Captures response time and redirects

**Result Examples**:

Success (Reachable with Redirect):
```json
{
  "status": "PASS",
  "findings": ["URL is reachable (HTTP 200), response time: 245ms"],
  "extractedValue": "https://go.microsoft.com/fwlink/?LinkID=808038",
  "actionRequired": "",
  "evidence": {
    "httpStatus": 200,
    "responseTime": 245,
    "redirectedTo": "https://privacy.microsoft.com/en-us/privacystatement"
  }
}
```

Failure (Wrong Protocol):
```json
{
  "status": "FAIL",
  "findings": ["URL must use HTTPS protocol (found: HTTP)"],
  "extractedValue": "http://example.com",
  "actionRequired": "Update URL to use HTTPS protocol"
}
```

Failure (Domain Mismatch - Test 1.3.2):
```json
{
  "status": "FAIL",
  "findings": ["Domain validation failed: learn.microsoft.com not in allowed list"],
  "extractedValue": "https://learn.microsoft.com/fabric",
  "actionRequired": "Update URL to point to Azure Marketplace or AppSource"
}
```

Failure (Broken Link):
```json
{
  "status": "FAIL",
  "findings": ["URL validation failed: HTTP 404"],
  "extractedValue": "https://example.com/broken-link",
  "actionRequired": "Fix broken link - URL returns 404 Not Found",
  "evidence": {
    "httpStatus": 404,
    "error": "HTTP 404 status"
  }
}
```
```

**Example Tests**:
- Test 1.3.1: Privacy policy URL (HTTPS + reachable)
- Test 1.3.2: Marketplace link (domain validation - CRITICAL compliance check)
- Test 1.3.3: Support URL (reachable)
- Test 1.3.4: Terms of service URL (HTTPS + reachable)

**Retry Strategy**:
- **Attempt 1**: Immediate request
- **Attempt 2**: After 1 second delay (if attempt 1 fails)
- **Attempt 3**: After 2 second delay (if attempt 2 fails)
- Skips retry for definitive failures (404, 403, etc.)
- Only retries on network errors and timeouts

**Error Handling**:
- No URL in manifest → FAIL with "No URL found in manifest"
- Empty URL → FAIL with "URL is empty in manifest"
- Invalid HTTPS → FAIL with "URL must use HTTPS protocol"
- Domain mismatch → FAIL with "Domain validation failed"
- Network timeout → FAIL with "Request timeout after Xms"
- HTTP 4xx/5xx → FAIL with specific status code
- Retry exhaustion → FAIL with last error message

**Note**: Uses HTTP HEAD requests for efficiency (minimal bandwidth). Domain validation is critical for Test 1.3.2 to ensure marketplace links point to actual Azure Marketplace or AppSource, not documentation sites.

---

### ImageValidator

**Method**: `IMAGE`  
**Type**: Automated  
**Purpose**: Validates single image dimensions and types

**Configuration**:
```json
{
  "field": "product.icon.name",
  "approvedDimensions": ["240x240"],
  "approvedTypes": ["image/png", "image/svg+xml"]
}
```

**Features**:
- ✅ **Direct manifest extraction** (no validator dependencies)
- ✅ Downloads images from manifest references
- ✅ Validates dimensions using Jimp library
- ✅ Validates MIME types against approved list
- ✅ Returns actual dimensions for debugging
- ✅ Supports absolute URLs and relative paths
- ✅ Resolves relative paths to assets directory

**How It Works**:
1. Extracts image reference directly from manifest using config.field
2. Resolves image URL (absolute or relative to assets directory)
3. Downloads image to temporary file
4. Reads image with Jimp to get dimensions and MIME type
5. Validates dimensions and type against approved lists
6. Returns result with actual dimensions for audit trail

**Example Tests**:
- Product icon 240x240 pixels
- Favicon dimensions (16x16, 32x32)
- Banner image 1920x240 pixels
- Artifact icons

**Note**: Does NOT depend on ManifestValidator. Reads manifest directly.

---

### ImagesValidator

**Method**: `IMAGES`  
**Type**: Automated  
**Purpose**: Validates multiple images from manifest arrays

**Configuration**:
```json
{
  "field": "product.createExperience.cards[].icon.name",
  "approvedDimensions": ["24x24", "32x32"],
  "approvedTypes": ["image/png", "image/svg+xml"],
  "errorOnEmpty": false
}
```

**Features**:
- ✅ **Array path parsing** with `[]` notation
- ✅ **Batch validation** of image collections
- ✅ **Result aggregation** (all must pass for overall PASS)
- ✅ **Empty array handling** (configurable: optional vs required)
- ✅ **Detailed failure reporting** per image with index
- ✅ Extends ImageValidator (reuses single image validation logic)

**How It Works**:
1. Parses array path to identify array location (before `[]`)
2. Extracts array from manifest (e.g., `artifacts[]` → `manifest.artifacts`)
3. For each array element, validates the nested image reference
4. Aggregates results: ALL images must pass for overall PASS
5. Handles empty arrays based on `errorOnEmpty` configuration

**Array Path Examples**:
- `artifacts[].icon.name` → Validates all artifact icons
- `product.createExperience.cards[].icon.name` → Validates all card icons
- `tabs[].icon.name` → Validates all tab icons

**Example Tests**:
- Create experience card icons (multiple)
- Custom action icons (array)
- Tab icons (collection)
- Artifact icons (all artifacts)

**Result Aggregation**:
- All pass → `status: PASS`, reports total count
- Any fail → `status: FAIL`, reports which images failed
- Empty array + errorOnEmpty=false → `status: PASS` (optional)
- Empty array + errorOnEmpty=true → `status: FAIL` (required)

**Note**: Does NOT depend on ManifestValidator. Reads manifest directly.

---

### ManualValidator

**Method**: `MANUAL`  
**Type**: Interactive  
**Purpose**: Human-in-the-loop UX validation

**Configuration**:
```json
{
  "instructions": "Verify colors, typography, spacing match Fabric design guidelines"
}
```

**Features**:
- ✅ Opens workload in browser automatically
- ✅ Displays test requirements with formatting
- ✅ Interactive prompts for status/evidence
- ✅ Support for re-validation (keep current status)
- ✅ Proper browser lifecycle management

**Example Tests**:
- Visual design consistency
- User interaction flows
- Contextual appropriateness
- Subjective quality assessments

**User Flow**:
1. Browser opens with workload detail page
2. Test requirements displayed in terminal
3. User manually tests feature
4. User enters validation result (PASS/FAIL/WARNING/SKIP)
5. User provides findings and actions (if needed)
6. Result saved to test case

---

### UXValidator

**Method**: `UX_VALIDATOR`  
**Type**: Automated (CSS/XPath)  
**Purpose**: Validates UX elements using CSS selectors and XPath expressions against live workload interfaces

**Configuration**:
```json
{
  "targetURL": "https://app.fabric.microsoft.com/workload/editor",
  "cssSelectors": [".ribbon-menu", "#save-button"],
  "xpathSelectors": ["//button[text()='Save']"],
  "itemName": "MyWorkload.Editor",
  "waitFor": 2000
}
```

**Key Features**:
- ✅ **CSS Selector Validation**: Element existence, visibility, count, attributes
- ✅ **XPath Expression Validation**: Full XPath support with count and content checks
- ✅ **Iframe Detection**: Automatically finds and switches to workload iframe
- ✅ **URL Caching**: Avoids redundant navigation for performance
- ✅ **Iframe Caching**: Reuses iframe reference across validations
- ✅ **Browser Recovery**: Automatic reconnection on connection loss
- ✅ **Count Conditions**: Flexible element count validation (>, <, >=, <=, =, !=)
- ✅ **Attribute Validation**: Validates element attributes and properties
- ✅ **Visibility Checks**: Validates element visibility (CSS visibility, display, opacity)

**Configuration Options**:
- `targetURL` (string): URL to navigate to (supports {{itemEditorURL}} placeholder)
- `cssSelectors` (string[]|Object[]): CSS selectors to validate
- `xpathSelectors` (string[]|Object[]): XPath expressions to validate
- `itemName` (string): Item name for iframe detection (e.g., "MyWorkload.Editor")
- `waitFor` (number): Wait time after navigation in milliseconds (default: 2000)

**CSS Selector Formats**:

Simple String (Element Existence):
```json
"cssSelectors": [".my-element", "#save-button"]
```

Object with Options (Advanced Validation):
```json
"cssSelectors": [
  {
    "selector": ".menu-item",
    "count": ">= 3",
    "visible": true,
    "attributes": {
      "aria-label": "Menu",
      "role": "menuitem"
    }
  }
]
```

**XPath Selector Formats**:

Simple String (Element Existence):
```json
"xpathSelectors": ["//button[text()='Save']"]
```

Object with Options (Advanced Validation):
```json
"xpathSelectors": [
  {
    "xpath": "//div[@role='toolbar']",
    "count": "= 1",
    "textContent": "Save"
  }
]
```

**How It Works**:
1. **Connect**: Connects to existing Edge browser on port 9222 (or launches new instance)
2. **Validate Connection**: Ensures browser and page are still valid (reconnects if needed)
3. **Navigate**: Navigates to target URL (uses cached URL if unchanged)
4. **Find Iframe**: Detects and enters iframe by itemName (for Fabric workloads)
5. **Validate CSS**: Checks CSS selectors (existence, visibility, count, attributes)
6. **Validate XPath**: Checks XPath expressions (existence, count, content)
7. **Aggregate**: Combines results and determines overall status
8. **Report**: Returns detailed result with findings and evidence

**URL & Iframe Caching**:
- Caches target URL to avoid redundant navigations
- Only navigates if URL changes or iframe cache invalid
- Caches iframe reference for reuse across validations
- Significantly improves performance for multi-test runs
- Clears all caches on browser reconnection

**Browser Connection Recovery**:
- Validates browser connection before each validation
- Automatically reconnects if connection lost or page closed
- Clears all cached state (URL, iframe) on reconnection
- Prefers existing browser, falls back to launching new instance
- Ensures robust validation even with unstable browser sessions

**Result Examples**:

Success (All Selectors Found):
```json
{
  "status": "PASS",
  "findings": ["All 3 CSS selectors validated successfully (in iframe: MyWorkload.Editor)"],
  "extractedValue": "https://app.fabric.microsoft.com/workload/editor",
  "actionRequired": "",
  "evidence": {
    "cssResults": [
      { "selector": ".ribbon-menu", "found": true, "count": 1, "visible": true },
      { "selector": "#save-button", "found": true, "count": 1, "visible": true }
    ],
    "inIframe": true,
    "itemName": "MyWorkload.Editor"
  }
}
```

Failure (Selectors Not Found):
```json
{
  "status": "FAIL",
  "findings": [
    "CSS selector '.missing-element' not found",
    "CSS selector '#broken-button' not found"
  ],
  "extractedValue": "https://app.fabric.microsoft.com/workload/editor",
  "actionRequired": "Fix CSS selectors: '.missing-element' not found, '#broken-button' not found",
  "evidence": {
    "cssResults": [
      { "selector": ".missing-element", "found": false, "error": "Element not found" },
      { "selector": "#broken-button", "found": false, "error": "Element not found" }
    ]
  }
}
```

**Example Tests**:
- UX Definition compliance (CSS selectors from UX_definitions.md)
- UI elements present and visible
- Element count validation (menus, buttons, toolbars)
- Attribute validation (aria-labels, roles, disabled states)
- XPath-based content validation

**Error Handling**:
- Browser connection lost → Automatic reconnection with state reset
- Iframe detached → Re-finds iframe or falls back to main page
- Navigation timeout → Reports timeout error with actionRequired
- Element not found → Reports which selectors failed
- Invalid selector → Reports syntax error with actionRequired

**Special Capabilities**:
- `takeScreenshot(filename)`: Capture screenshot for debugging
- `executeScript(script)`: Execute custom JavaScript for advanced validation
- `getAllElements(selector)`: Get all matching elements for inspection

**Note**: Prefers connecting to existing browser (port 9222) for authenticated sessions. Falls back to launching new browser if connection fails. Iframe detection is critical for Microsoft Fabric workload validation.

---

### AttestationValidator

**Method**: `ATTESTATION`  
**Type**: Automated (Fully Automatic)  
**Purpose**: Validates attestation documents for certification compliance

**Configuration**:
```json
{
  "containsStrings": ["certification", "compliance", "security", "data protection", "{{workloadName}}"]
}
```

**Features**:
- ✅ **Fully Automated** - No user interaction required
- ✅ **Multi-format Support** - PDF, DOCX, TXT, HTML, Markdown
- ✅ **Document Download** - Automatic download during initialization
- ✅ **Text Extraction** - Extracts text from various document formats
- ✅ **Case-insensitive Search** - Finds required terms regardless of case
- ✅ **Redirect Handling** - Follows go.microsoft.com and other redirects
- ✅ **Error Recovery** - Automatic re-download on failure
- ✅ **Detailed Metadata** - Returns HTTP status, content type, redirect chain

**How It Works**:
1. **Initialize**: Downloads attestation document from manifest URL
   - Extracts URL from: `product.productDetail.supportLink.certification.url`
   - Downloads document (follows redirects)
   - Extracts text based on content type
   - Caches content for all test cases

2. **Validate**: Checks document accessibility and required content
   - Verifies document was downloaded successfully
   - Re-downloads if content missing (recovery)
   - Searches for required terms (case-insensitive)
   - Returns PASS if all terms found, FAIL if any missing

3. **Report**: Provides detailed validation results
   - Lists found and missing terms
   - Reports download metadata (status, redirects, content type)
   - Specifies actionRequired for missing terms

**Validation Modes**:
- **Accessibility Only** (no containsStrings):
  - Verifies document can be downloaded
  - Returns PASS if accessible
  - No content validation

- **Content Validation** (with containsStrings):
  - Downloads and extracts text
  - Checks for all required terms
  - Returns PASS only if ALL terms found
  - Returns FAIL with missing terms list

**Supported Document Formats**:
- PDF (.pdf) - Uses pdf-parse library
- Word Documents (.docx) - Uses mammoth library
- Plain Text (.txt) - Direct text reading
- HTML (.html, .htm) - HTML to text conversion
- Markdown (.md) - Markdown parsing

**Example Tests**:
- Certification attestation document accessible
- Document contains required compliance terms
- Security attestation includes all required sections
- Data protection statements present

**Recovery Features**:
- Automatic re-download if initial download failed
- Re-extraction if text content empty
- Detailed error messages for troubleshooting

**Result Information**:
```json
{
  "status": "PASS",
  "findings": ["Attestation contains all required terms (4/4): certification, compliance, security, data protection"],
  "automaticCheck": {
    "foundWords": ["certification", "compliance", "security", "data protection"],
    "missingWords": [],
    "allFound": true,
    "totalRequired": 4,
    "totalFound": 4
  },
  "downloadInfo": {
    "statusCode": 200,
    "contentType": "application/pdf",
    "contentLength": 52480,
    "redirects": 1
  },
  "attestationUrl": "https://docs.microsoft.com/final/url",
  "originalUrl": "https://go.microsoft.com/fwlink/?linkid=12345"
}
```

**Note**: Fully automatic validator - downloads document during initialization and validates content without user interaction.

---

### ManifestImageAssetsValidator

**Method**: `MANIFEST_IMAGE_ASSETS_VALIDATOR`  
**Type**: Automated  
**Purpose**: Validates ALL images in manifest assetsV2.images array for type approval and template detection

**Configuration**:
```json
{
  // No configuration needed - automatically validates ALL images
}
```

**Key Features**:
- ✅ **Bulk Image Validation**: Validates ALL images in manifest in single operation
- ✅ **Template Detection**: SHA-256 hash comparison identifies default/template images
- ✅ **Type Enforcement**: Only approved MIME types (PNG, JPEG, SVG) allowed
- ✅ **Data URL Validation**: Checks base64 data URL format for all images
- ✅ **Detailed Evidence**: Per-image issue reporting for debugging
- ✅ **Graceful Degradation**: Continues validation even if template loading fails

**Approved Image Types**:
- ✅ `image/png` - Portable Network Graphics (recommended for icons/logos)
- ✅ `image/jpeg` - JPEG images (recommended for photos/screenshots)
- ✅ `image/svg+xml` - Scalable Vector Graphics (recommended for scalable icons)
- ❌ `image/gif` - Not approved
- ❌ `image/webp` - Not approved
- ❌ `image/bmp` - Not approved

**Validation Checks**:

1. **Approved Image Types**
   - Validates MIME type against approved list
   - FAIL if any images have unapproved types

2. **Template/Default Image Detection**
   - Computes SHA-256 hash of each image's base64 data
   - Compares against template image hashes
   - FAIL if any images match template/default images
   - Publishers must replace template images with custom branding

3. **Valid Data URLs**
   - Format: `data:image/{type};base64,{base64data}`
   - Validates format using regex pattern
   - FAIL if dataUrl missing or invalid

**How It Works**:
1. **Initialize**: Loads template images from ValidationContext.getOriginalAssetsPaths()
2. **Hash Templates**: Computes SHA-256 hash for each template image
3. **Extract Images**: Retrieves all images from manifest.assetsV2.images array
4. **Validate Each**:
   - Check dataUrl exists and valid format
   - Parse dataUrl to extract MIME type and base64 data
   - Validate MIME type against approved types
   - Compute SHA-256 hash of image data
   - Check hash against template hashes
5. **Aggregate**: Collects all issues across images
6. **Report**: Returns PASS if all images valid, FAIL with detailed evidence otherwise

**Result Structure**:

Success (All Valid):
```json
{
  "status": "PASS",
  "findings": ["All 8 images validated successfully"],
  "evidence": "All images have approved types and are custom (not template images). Valid types: 8, Custom images: 8",
  "extractedValue": "8 images found in manifest",
  "actionRequired": "None"
}
```

Failure (Invalid Types):
```json
{
  "status": "FAIL",
  "findings": [
    "Image 'banner' has invalid type: image/gif (approved: image/png, image/jpeg, image/svg+xml)",
    "Image 'logo' has invalid type: image/bmp (approved: image/png, image/jpeg, image/svg+xml)"
  ],
  "evidence": "Total images analyzed: 8\nValid types: 6\nCustom images: 8\n\n❌ Invalid Image Types:\n  - \"banner\": image/gif (approved: image/png, image/jpeg, image/svg+xml)\n  - \"logo\": image/bmp (approved: image/png, image/jpeg, image/svg+xml)",
  "extractedValue": "8 images found in manifest",
  "actionRequired": "Update images to use approved types: image/png, image/jpeg, or image/svg+xml"
}
```

Failure (Template Images):
```json
{
  "status": "FAIL",
  "findings": [
    "Image 'icon' is using template/default image: DefaultIcon.png",
    "Image 'banner' is using template/default image: DefaultBanner.png"
  ],
  "evidence": "Total images analyzed: 8\nValid types: 8\nCustom images: 6\n\n❌ Template/Default Images Detected:\n  - \"icon\": Matches template file \"DefaultIcon.png\"\n  - \"banner\": Matches template file \"DefaultBanner.png\"",
  "extractedValue": "8 images found in manifest",
  "actionRequired": "Replace template/default images with custom branding images specific to your workload"
}
```

**Example Tests**:
- Test 3.1.4: All images use approved types (PNG/JPEG/SVG)
- Test 3.1.4: No template/default images in manifest
- Test 3.1.4: All images have valid base64 data URLs

**Relationship to Other Validators**:
- **ManifestImageAssetsValidator**: Validates ALL images (types, templates, data URLs) - bulk validation
- **ImageValidator**: Validates SPECIFIC image dimensions and types - targeted validation
- **ImagesValidator**: Validates multiple SPECIFIC images (array handling) - targeted array validation

Use ManifestImageAssetsValidator for comprehensive image asset compliance.  
Use ImageValidator/ImagesValidator for dimension requirements on specific images.

**Error Handling**:
- No assetsV2.images → PENDING status (not failure - may be intentional)
- Template loading fails → Warning logged, continues without template detection
- Invalid dataUrl format → FAIL with specific images listed
- Validation error → FAIL with error message and stack trace

**Note**: Template image detection requires ValidationContext.getOriginalAssetsPaths() to return valid path. Template loading is silent fail - validation continues even if templates unavailable.

---

## Usage Examples

### Example 1: Basic Validator Usage

```javascript
const ManifestValidator = require('./validators/manifest_validator');
const ValidationContext = require('./orchestrators/validation_context');

// Create context
const context = new ValidationContext(workloadName, stage, validationId);
await context.initialize();

// Create validator
const validator = new ManifestValidator();

// Validate single test
await validator.validate(context, testCase, { skipPassedTests: true });

// Access result
const result = testCase.validation.methods.MANIFEST.result;
console.log(result.status); // 'PASS', 'FAIL', etc.
```

### Example 2: Batch Validation

```javascript
// Load test cases
const testCases = require('./_spec/Testcases_Workload.json');

// Filter tests for this validator
const manifestTests = testCases.filter(tc => 
    tc.validation?.methods?.MANIFEST
);

// Validate all tests
await validator.validateBatch(context, manifestTests, {
    skipPassedTests: true,
    skipInteractiveTests: false
});
```

### Example 3: Interactive Validation

```javascript
const ManualValidator = require('./validators/manual_validator');

// Create validator
const manualValidator = new ManualValidator({
    debugPort: 9222,
    useExistingBrowser: true
});

// Initialize (opens browser)
await manualValidator.initialize(context);

// Validate test (prompts user)
await manualValidator.validate(context, testCase);

// Cleanup (closes or disconnects browser)
await manualValidator.cleanup();
```

### Example 4: Custom Validator

```javascript
const BaseValidator = require('./validators/base_validator');

class CustomValidator extends BaseValidator {
    constructor(config = {}) {
        super('CUSTOM', config);
    }
    
    async performValidation(context, config) {
        const manifest = await context.getManifest();
        const value = this.extractManifestValue(manifest, config.field);
        
        if (value && value.length > 0) {
            return {
                status: TestStatus.PASS,
                finding: 'Custom validation passed',
                extractedValue: value
            };
        } else {
            return {
                status: TestStatus.FAIL,
                finding: 'Custom validation failed',
                actionRequired: 'Fix the issue'
            };
        }
    }
}

module.exports = CustomValidator;
```

---

## Best Practices

### 1. Validator Implementation

✅ **DO**:
- Extend BaseValidator or InteractiveBaseValidator
- Implement `performValidation(context, config)` method
- Return complete result objects with status, finding, actionRequired
- Use `extractManifestValue()` for nested manifest paths
- Override `initialize()` for setup (connections, downloads)
- Override `cleanup()` for resource cleanup (close connections)

❌ **DON'T**:
- Modify test case objects directly (use `writeResult()`)
- Throw errors from `performValidation()` (return ERROR status instead)
- Mix validation logic with result writing (separate concerns)
- Leave resources open (always implement cleanup())

### 2. Browser Management

✅ **DO**:
- Use InteractiveBaseValidator for browser-based validators
- Connect to existing browser when possible (faster)
- Track `launchedBrowser` flag for proper cleanup
- Cache URLs and iframes for performance
- Validate browser connection before operations

❌ **DON'T**:
- Launch multiple browser instances (use existing)
- Leave browsers open after validation (cleanup properly)
- Navigate unnecessarily (check cached URL first)
- Mix spawn-based and Puppeteer approaches (use Puppeteer only)

### 3. Test Case Design

✅ **DO**:
- Provide clear test descriptions
- Include specific instructions for manual tests
- Use appropriate validation methods for requirements
- Configure retries and timeouts appropriately
- Mark tests as required or optional per stage

❌ **DON'T**:
- Use MANUAL for automatable tests (prefer UX/MANIFEST)
- Skip actionRequired for failures (users need guidance)
- Use vague descriptions (be specific)

### 4. Error Handling

✅ **DO**:
- Return ERROR status for validation failures
- Include error details in finding
- Log errors with context
- Handle errors in cleanup() gracefully

❌ **DON'T**:
- Let errors crash the validator
- Swallow errors silently
- Throw errors from cleanup() (log instead)

### 5. Performance

✅ **DO**:
- Use skipPassedTests option to avoid re-validation
- Cache URLs and iframes to avoid reloads
- Use existing browser connections (faster)
- Batch validate tests for efficiency

❌ **DON'T**:
- Re-validate passed tests unnecessarily
- Navigate on every test (use caching)
- Launch browser for every test (reuse connection)

---

## Cleanup Status ✅

**Date**: October 18, 2025

### Completed Tasks

✅ **base_validator.js**: Comprehensive documentation added, extractValueFromPath alias created  
✅ **interactive_base_validator.js**: Removed obsolete methods, documented browser management  
✅ **manual_validator.js**: Complete documentation, consistent with UX validator

### Removed Obsolete Methods

The following obsolete methods were **completely removed**:
- ❌ `openBrowser()` - Old spawn-based browser launch (~45 lines)
- ❌ `colorize()` - ANSI color wrapper (replaced by chalk)
- ❌ `sleep()` - Simple delay helper (moved to validators that need it)
- ❌ `promptForStatus()` - Old readline-based prompts (~35 lines)
- ❌ `displaySummary()` - Old terminal summary (~45 lines)
- ❌ `prompt()` - Readline wrapper (~8 lines)
- ❌ `colors` property - ANSI color codes object
- ❌ `browserProcess` property - Old spawn process tracking

**Total Removed**: ~200 lines of obsolete code

### Current Browser Management

**Single Unified Approach**: Puppeteer-based only

**Key Methods**:
- `_connectToExistingBrowser()` - Connect to Edge on port 9222
- `_launchBrowserWithAuth()` - Launch new Edge with profile
- `_navigateToURL()` - Navigate with caching
- `_findAndEnterIframe()` - Iframe detection
- `cleanup()` - Close if launched, disconnect if connected

**Status**: ✅ **Production Ready**

---

## Future Enhancements

### Potential Improvements

1. **Parallel Validation**: Run non-interactive validators in parallel
2. **Caching Layer**: Cache manifest/assets across validators
3. **Visual Regression**: Screenshot comparison for UX tests
4. **Performance Metrics**: Track validation timing/bottlenecks
5. **Validator Plugins**: Dynamic validator loading
6. **Cloud Integration**: Upload results to Azure Storage
7. **Real-time Progress**: WebSocket progress updates
8. **Validator Marketplace**: Share custom validators

### Contributing

To add a new validator:

1. Extend `BaseValidator` or `InteractiveBaseValidator`
2. Implement `performValidation(context, config)`
3. Add validator to `ValidationEngine` registration
4. Create test specifications in `_spec/`
5. Document in this file
6. Add unit tests

---

## Support

For questions or issues:
- **Repository**: azure-data-intelligence-platform/CustomWorkloadsValidation
- **Branch**: main
- **Documentation**: /docs/VALIDATORS.md (this file)
- **Examples**: /validator/validators/ (reference implementations)

---

**Document Status**: ✅ Complete and Current  
**Last Verified**: October 18, 2025  
**Validator Version**: 2.0 (Unified Browser Management)
