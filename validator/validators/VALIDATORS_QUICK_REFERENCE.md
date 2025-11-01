# Validators - Quick Reference

Fast lookup guide for validator usage and common patterns.

## Available Validators

| Validator | Method | Type | Usage |
|-----------|--------|------|-------|
| ManifestValidator | MANIFEST_VALIDATOR | Automated | Manifest field validation |
| LinkValidator | LINK_VALIDATOR | Automated | URL validation |
| ImageValidator | IMAGE_VALIDATOR | Automated | Single image validation |
| ImagesValidator | IMAGES_VALIDATOR | Automated | Multiple image validation |
| AttestationValidator | ATTESTATION | Automated | Document verification |
| ManualValidator | MANUAL | Interactive | Human verification |
| UXValidator | VISUAL_VALIDATOR | Interactive | Visual/CSS validation |

## Quick Usage

### Register All Validators

```javascript
const { ValidationEngine } = require('../orchestrators');
const validators = require('./validators');

const engine = new ValidationEngine();
engine.registerValidator(new validators.ManifestValidator());
engine.registerValidator(new validators.LinkValidator());
engine.registerValidator(new validators.ImageValidator());
engine.registerValidator(new validators.ImagesValidator());
engine.registerValidator(new validators.AttestationValidator());
engine.registerValidator(new validators.ManualValidator());
engine.registerValidator(new validators.UXValidator());
```

### Use Individual Validator

```javascript
const { ManifestValidator } = require('./validators');

const validator = new ManifestValidator();
const result = await validator.validate(test, context);
```

## Test Configuration Patterns

### Manifest Validation

```json
{
  "validation": {
    "methods": ["MANIFEST_VALIDATOR"],
    "MANIFEST_VALIDATOR": {
      "fieldPath": "product.displayName.en-US",
      "requirements": {
        "required": true,
        "minLength": 3,
        "maxLength": 100
      }
    }
  }
}
```

### Link Validation

```json
{
  "validation": {
    "methods": ["LINK_VALIDATOR"],
    "LINK_VALIDATOR": {
      "urlField": "product.links.marketplace",
      "expectedDomains": ["azuremarketplace.microsoft.com"]
    }
  }
}
```

### Image Validation (Single)

```json
{
  "validation": {
    "methods": ["IMAGE_VALIDATOR"],
    "IMAGE_VALIDATOR": {
      "imageField": "product.assets.banner",
      "expectedDimensions": {
        "width": 1920,
        "height": 240
      }
    }
  }
}
```

### Image Validation (Multiple)

```json
{
  "validation": {
    "methods": ["IMAGES_VALIDATOR"],
    "IMAGES_VALIDATOR": {
      "imagesField": "product.assets.screenshots",
      "expectedDimensions": {
        "width": 1280,
        "height": 720
      },
      "minCount": 3,
      "maxCount": 5
    }
  }
}
```

### Attestation Validation

```json
{
  "validation": {
    "methods": ["ATTESTATION"],
    "ATTESTATION": {
      "documentUrl": "https://example.com/privacy-policy",
      "containsStrings": [
        "{{workloadName}} Privacy Policy",
        "Data collected by {{workloadId}}"
      ]
    }
  }
}
```

### Manual Validation

```json
{
  "validation": {
    "methods": ["MANUAL"],
    "MANUAL": {
      "instructions": "Verify the workload icon is clear and professional"
    }
  }
}
```

### UX Validation (CSS)

```json
{
  "validation": {
    "methods": ["VISUAL_VALIDATOR"],
    "VISUAL_VALIDATOR": {
      "cssSelectors": [".workload-editor", "#main-content"],
      "targetURL": "{{itemEditorURL}}",
      "waitFor": 2000
    }
  }
}
```

## Placeholder Usage

### Supported Placeholders

| Placeholder | Description | Example Value |
|-------------|-------------|---------------|
| `{{workloadName}}` | Workload display name | "SAS DBDev Red" |
| `{{workloadId}}` | Workload identifier | "SAS.DBDevRed" |
| `{{itemName}}` | Item display name | "Decision" |
| `{{itemId}}` | Item identifier | "SAS.DBDevRed.Decision" |

### Example with Placeholders

```json
{
  "ATTESTATION": {
    "containsStrings": [
      "{{workloadName}} is published by {{workloadId}}",
      "Contact support for {{itemName}}"
    ]
  }
}
```

Auto-resolves to:
```json
{
  "containsStrings": [
    "SAS DBDev Red is published by SAS.DBDevRed",
    "Contact support for Decision"
  ]
}
```

## Status Values

| Status | Meaning | Priority |
|--------|---------|----------|
| ERROR | Execution error | Highest |
| FAIL | Validation failed | High |
| WARNING | Non-critical issue | Medium |
| PASS | Validation passed | Low |
| PENDING | Not yet validated | Lowest |

## Common Code Patterns

### Pattern 1: Check Required Field

```javascript
const fieldValue = this.getNestedValue(manifest, config.fieldPath);

if (!fieldValue) {
  return {
    status: TestStatus.FAIL,
    finding: `Required field '${config.fieldPath}' is missing`,
    actionRequired: "Add required field to manifest"
  };
}
```

### Pattern 2: Validate URL

```javascript
try {
  const response = await axios.head(url);
  return {
    status: TestStatus.PASS,
    finding: `URL is reachable (HTTP ${response.status})`
  };
} catch (error) {
  return {
    status: TestStatus.FAIL,
    finding: `URL not reachable: ${error.message}`
  };
}
```

### Pattern 3: Check Image Dimensions

```javascript
const metadata = await sharp(imageBuffer).metadata();

if (metadata.width === expectedWidth && metadata.height === expectedHeight) {
  return {
    status: TestStatus.PASS,
    finding: `Image dimensions correct: ${metadata.width}x${metadata.height}`
  };
} else {
  return {
    status: TestStatus.FAIL,
    finding: `Incorrect: ${metadata.width}x${metadata.height}, Expected: ${expectedWidth}x${expectedHeight}`
  };
}
```

### Pattern 4: Interactive Prompt

```javascript
const answer = await inquirer.prompt([{
  type: 'list',
  name: 'result',
  message: test.testName,
  choices: ['PASS', 'FAIL', 'WARNING']
}]);

return {
  status: TestStatus[answer.result],
  finding: `Manual verification: ${answer.result}`
};
```

### Pattern 5: CSS Element Check

```javascript
const element = await page.$(cssSelector);

if (element) {
  return {
    status: TestStatus.PASS,
    finding: `Element found: ${cssSelector}`
  };
} else {
  return {
    status: TestStatus.WARNING,  // UX issues are warnings
    finding: `Element not found: ${cssSelector}`
  };
}
```

## Validator Result Format

All validators return this structure:

```javascript
{
  status: 'PASS' | 'FAIL' | 'WARNING' | 'ERROR' | 'PENDING',
  finding: 'Human-readable description',
  evidence: 'Detailed evidence (optional)',
  extractedValue: 'Value extracted from validation (optional)',
  actionRequired: 'Required action if failed (optional)',
  timestamp: '2025-10-19T10:30:00Z',
  attachments: ['path/to/screenshot.png'] // (optional)
}
```

## Test Configuration Structure

```javascript
{
  testId: "1.1",
  testName: "Test Name",
  category: "Business Requirements",
  status: "PENDING",  // Overall test status
  validation: {
    methods: ["MANIFEST_VALIDATOR", "LINK_VALIDATOR"],
    MANIFEST_VALIDATOR: { /* config */ },
    LINK_VALIDATOR: { /* config */ }
  },
  results: {
    MANIFEST_VALIDATOR: { /* result */ },
    LINK_VALIDATOR: { /* result */ }
  }
}
```

## Validation Execution Flow

```
1. ValidationEngine.executeValidation(context)
   ↓
2. For each test in testSpec:
   ↓
3. For each method in test.validation.methods:
   ↓
4. Get validator for method from registry
   ↓
5. validator.validate(test, context)
   ↓
6. Save result to test.results[method]
   ↓
7. Update test.status based on method results
   ↓
8. Save updated test file
```

## Custom Validator Template

```javascript
const BaseValidator = require('./base_validator');
const TestStatus = require('./test_status');

class MyCustomValidator extends BaseValidator {
  getSupportedMethods() {
    return ['MY_CUSTOM_METHOD'];
  }

  async performValidation(test, context) {
    const config = test.validation.MY_CUSTOM_METHOD;
    
    try {
      // Your validation logic here
      
      return {
        status: TestStatus.PASS,
        finding: 'Validation passed',
        timestamp: this.getCurrentTimestamp()
      };
    } catch (error) {
      return {
        status: TestStatus.ERROR,
        finding: `Validation error: ${error.message}`,
        timestamp: this.getCurrentTimestamp()
      };
    }
  }
}

module.exports = MyCustomValidator;
```

## Troubleshooting Quick Fixes

### Tests Being Skipped
```javascript
// Check registered validators
console.log('Registered:', Array.from(engine.validators.keys()));

// Register missing validator
engine.registerValidator(new MissingValidator());
```

### Placeholders Not Resolving
```javascript
// Ensure context loaded
await context.loadMetadata();
await context.loadManifest();
```

### Browser Issues
```javascript
// Use InteractiveBaseValidator for browser management
class MyValidator extends InteractiveBaseValidator {
  // Browser lifecycle handled automatically
}
```

### Status Not Updating
```javascript
// Check status priority (ERROR > FAIL > WARNING > PASS)
// Ensure method results use correct status constants
return { status: TestStatus.FAIL };  // ✅ Good
return { status: 'FAIL' };           // ❌ Bad (string)
```

## Related Commands

```bash
# Run validation with all validators
node index.js --validate --validationId 1857190

# Check which validators are being used
# (Check test spec files in _spec folder)

# Test syntax
node -c validator/validators/manifest_validator.js
```

## Status Priority Decision Table

| Method Results | Final Test Status |
|----------------|-------------------|
| All PASS | PASS |
| Any ERROR | ERROR |
| Any FAIL (no ERROR) | FAIL |
| Any WARNING (no FAIL/ERROR) | WARNING |
| All PENDING | PENDING |
| Mix PASS/PENDING | PENDING |

## Field Path Examples

```javascript
// Simple field
"product.displayName"

// Nested with locale
"product.displayName.en-US"

// Array index
"product.assets.screenshots[0]"

// Deep nesting
"product.productDetail.publisher.contact.email"
```

## Expected Test Count by Method

| Method | Typical Count | Category |
|--------|---------------|----------|
| MANIFEST_VALIDATOR | 15-20 | Business/Technical |
| LINK_VALIDATOR | 5-8 | Business |
| IMAGE_VALIDATOR | 2-3 | Design/UX |
| ATTESTATION | 3-5 | Compliance |
| MANUAL | 8-12 | Design/UX |
| VISUAL_VALIDATOR | 1-2 | Design/UX |

## Import Statement

```javascript
// Import all validators
const validators = require('./validators');

// Or import individually
const { 
  ManifestValidator,
  LinkValidator,
  ImageValidator,
  AttestationValidator,
  ManualValidator,
  UXValidator
} = require('./validators');
```

## Context Properties

```javascript
// Available in all validators via context parameter
context.manifest      // Parsed manifest object
context.workloadId    // "Publisher.Workload"
context.itemName      // "ItemName"
context.itemId        // "Publisher.Workload.ItemName"
context.testData      // Current test configuration
context.results       // Existing test results
```

---

**Last Updated**: October 19, 2025  
**Quick Reference Version**: 1.0
