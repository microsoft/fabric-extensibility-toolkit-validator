# Validators Module

Automated and interactive validators for Microsoft Fabric workload certification.

## 📚 Documentation

- **[VALIDATORS_REFERENCE.md](./VALIDATORS_REFERENCE.md)** - Complete validator architecture and reference
- **[VALIDATORS_QUICK_REFERENCE.md](./VALIDATORS_QUICK_REFERENCE.md)** - Quick command reference and patterns

## Overview

The validators module provides a modular, extensible validation system for certifying Microsoft Fabric workloads. Each validator handles specific validation methods and integrates with the ValidationEngine for orchestrated execution.

### Key Features

- **Modular Design** - Each validator type handles specific validation methods
- **Unified Browser Management** - Single Puppeteer-based approach for interactive validators
- **Test Case Driven** - Validates against JSON specifications from `_spec/` folder
- **Evidence Collection** - Captures detailed findings, actions, and extracted values
- **Status Aggregation** - Method results roll up to test-level status
- **Re-validation Support** - Skip passed tests or re-validate existing results
- **Placeholder System** - Dynamic placeholders ({{workloadName}}, {{itemName}}, etc.)

## Available Validators

### Automated Validators

| Validator | Method | Purpose |
|-----------|--------|---------|
| **ManifestValidator** | MANIFEST_VALIDATOR | Validates manifest field values and structure |
| **LinkValidator** | LINK_VALIDATOR | Validates URL reachability and domain correctness |
| **ImageValidator** | IMAGE_VALIDATOR | Validates single image dimensions and types |
| **ImagesValidator** | IMAGES_VALIDATOR | Validates multiple images in arrays |
| **AttestationValidator** | ATTESTATION | Verifies document content and requirements |

### Interactive Validators

| Validator | Method | Purpose |
|-----------|--------|---------|
| **ManualValidator** | MANUAL | Human verification with interactive prompts |
| **UXValidator** | VISUAL_VALIDATOR | Automated CSS/XPath validation + visual checks |

### Base Classes

| Class | Purpose |
|-------|---------|
| **BaseValidator** | Base class with shared functionality (placeholder replacement, logging) |
| **InteractiveBaseValidator** | Base class for validators requiring browser automation |

## Quick Start

### Register Validators with ValidationEngine

```javascript
const { ValidationEngine } = require('../orchestrators/validation_engine');
const { 
  ManifestValidator, 
  LinkValidator, 
  AttestationValidator,
  ManualValidator,
  UXValidator 
} = require('./validators');

// Create engine
const engine = new ValidationEngine();

// Register validators
engine.registerValidator(new ManifestValidator());
engine.registerValidator(new LinkValidator());
engine.registerValidator(new AttestationValidator());
engine.registerValidator(new ManualValidator());
engine.registerValidator(new UXValidator());

// Execute validation
await engine.executeValidation(context);
```

### Use Individual Validator

```javascript
const { ManifestValidator } = require('./validators');
const validator = new ManifestValidator();

// Validate a test
const result = await validator.validate(test, context);

console.log(`Status: ${result.status}`);
console.log(`Finding: ${result.finding}`);
```

## Validation Methods

### Method Types

```javascript
// Automated - No user interaction
MANIFEST_VALIDATOR  // Manifest field validation
LINK_VALIDATOR      // URL validation
IMAGE_VALIDATOR     // Single image validation
IMAGES_VALIDATOR    // Multiple image validation
ATTESTATION         // Document content verification

// Interactive - Requires user interaction
MANUAL              // Human verification prompts
VISUAL_VALIDATOR    // Browser-based visual validation (returns WARNING)

// Hybrid - Automated with optional interaction
UX_VALIDATOR        // CSS/XPath validation with visual checks
```

## Placeholder System

All validators support dynamic placeholders for flexible test configuration:

### Supported Placeholders

- `{{workloadName}}` - Workload display name (e.g., "SAS DBDev Red")
- `{{workloadId}}` - Workload identifier (e.g., "SAS.DBDevRed")
- `{{itemName}}` - Item display name (e.g., "Decision")
- `{{itemId}}` - Item identifier (e.g., "SAS.DBDevRed.Decision")

### Usage Example

```javascript
// In test configuration
{
  "validation": {
    "methods": ["ATTESTATION"],
    "ATTESTATION": {
      "containsStrings": [
        "{{workloadName}} Privacy Policy",
        "Data collected by {{workloadId}}",
        "Contact {{itemName}} support"
      ]
    }
  }
}

// Automatically resolved during validation
// {{workloadName}} → "SAS DBDev Red"
// {{workloadId}} → "SAS.DBDevRed"
// {{itemName}} → "Decision"
```

## Test Status Flow

```
Test Object
  ├── status: "PENDING"  ← Overall test status
  └── results:
      ├── MANIFEST_VALIDATOR:
      │   └── status: "PASS"
      ├── LINK_VALIDATOR:
      │   └── status: "PASS"
      └── ATTESTATION:
          └── status: "FAIL"
      
Final Test Status → "FAIL" (any method failed)
```

### Status Priority (Highest to Lowest)

1. **ERROR** - Validation execution error
2. **FAIL** - Critical validation failure
3. **WARNING** - Non-critical issue (UX validators)
4. **PASS** - Validation succeeded
5. **PENDING** - Not yet validated

## Validator Architecture

### BaseValidator (Abstract)

Shared functionality for all validators:

```javascript
class BaseValidator {
  // Placeholder replacement (unified system)
  replacePlaceholders(input, context)
  
  // Validation lifecycle
  async validate(test, context)
  async performValidation(test, context)
  
  // Utilities
  normalizeStatus(status)
  getCurrentTimestamp()
}
```

### InteractiveBaseValidator (Abstract)

Extends BaseValidator for browser-based validators:

```javascript
class InteractiveBaseValidator extends BaseValidator {
  // Browser management
  async launchBrowser()
  async closeBrowser()
  
  // Navigation
  async navigateToUrl(url)
  
  // Element interaction
  async waitForElement(selector, timeout)
  async clickElement(selector)
  async typeInElement(selector, text)
}
```

## Validation Context

Validators receive a `ValidationContext` wrapper providing test-specific data:

```javascript
// Context properties available to validators
context.manifest      // Parsed manifest object
context.workloadId    // Workload identifier
context.itemName      // Current item name
context.itemId        // Current item identifier
context.testData      // Current test configuration
context.results       // Existing test results
```

## Test Configuration Example

```json
{
  "testId": "1.1",
  "testName": "Product Display Name",
  "category": "Business Requirements",
  "status": "PENDING",
  "validation": {
    "methods": ["MANIFEST_VALIDATOR", "LINK_VALIDATOR"],
    "MANIFEST_VALIDATOR": {
      "fieldPath": "product.displayName.en-US",
      "requirements": {
        "required": true,
        "minLength": 3,
        "maxLength": 100
      }
    },
    "LINK_VALIDATOR": {
      "urlField": "product.links.marketplace",
      "expectedDomains": ["azuremarketplace.microsoft.com", "appsource.microsoft.com"]
    }
  },
  "results": {}
}
```

## Error Handling

All validators implement consistent error handling:

```javascript
try {
  // Validation logic
  const result = await this.performValidation(test, context);
  return result;
} catch (error) {
  return {
    status: TestStatus.ERROR,
    finding: `Validation error: ${error.message}`,
    evidence: error.stack,
    timestamp: this.getCurrentTimestamp()
  };
}
```

## Best Practices

### 1. Always Register Required Validators

```javascript
// ✅ Good: Register all validators for methods in test spec
const engine = new ValidationEngine();
engine.registerValidator(new ManifestValidator());
engine.registerValidator(new LinkValidator());
engine.registerValidator(new AttestationValidator());

// ❌ Bad: Missing validators causes tests to be skipped
const engine = new ValidationEngine();
engine.registerValidator(new ManifestValidator());
// Tests using LINK_VALIDATOR will be skipped!
```

### 2. Use Placeholders for Reusable Tests

```javascript
// ✅ Good: Placeholders make tests reusable
{
  "containsStrings": ["{{workloadName}} is published by {{workloadId}}"]
}

// ❌ Bad: Hardcoded values require per-workload test files
{
  "containsStrings": ["SAS DBDev Red is published by SAS.DBDevRed"]
}
```

### 3. Handle Browser Lifecycle Properly

```javascript
// ✅ Good: Base class handles browser lifecycle
class MyInteractiveValidator extends InteractiveBaseValidator {
  async performValidation(test, context) {
    // Browser already launched by base class
    await this.navigateToUrl(url);
    // Validation logic
    // Browser will be closed by base class
  }
}

// ❌ Bad: Manual browser management can leak resources
class MyValidator {
  async validate(test, context) {
    const browser = await puppeteer.launch();
    // If error occurs, browser never closes!
  }
}
```

### 4. Return Consistent Status Objects

```javascript
// ✅ Good: Complete status object
return {
  status: TestStatus.PASS,
  finding: "Validation succeeded",
  evidence: "Field value: 'Example'",
  extractedValue: "Example",
  timestamp: this.getCurrentTimestamp()
};

// ❌ Bad: Missing required fields
return {
  status: "PASS"  // Missing finding, evidence, timestamp
};
```

### 5. Use WARNING for Non-Blocking Issues

```javascript
// ✅ Good: UX issues return WARNING (non-blocking)
if (!elementFound) {
  return {
    status: TestStatus.WARNING,
    finding: "Element not found (UX issue, not blocking)"
  };
}

// ❌ Bad: UX issues as FAIL (blocks certification)
if (!elementFound) {
  return {
    status: TestStatus.FAIL,
    finding: "Element not found"
  };
}
```

## Integration with ValidationEngine

Validators integrate with the engine through registration:

```javascript
// Engine maintains validator registry
const validators = new Map();

// Register validator for specific methods
registerValidator(validator) {
  const methods = validator.getSupportedMethods();
  methods.forEach(method => {
    this.validators.set(method, validator);
  });
}

// Execute validator for test
async validateTest(test, context) {
  const method = test.validation.method;
  const validator = this.validators.get(method);
  
  if (!validator) {
    // Skip test if no validator registered
    return;
  }
  
  const result = await validator.validate(test, context);
  // Save result to test.results[method]
}
```

## Common Patterns

### Pattern 1: Field Validation with Manifest

```javascript
// Validate required field
const fieldValue = this.getNestedValue(manifest, config.fieldPath);

if (!fieldValue) {
  return {
    status: TestStatus.FAIL,
    finding: `Required field '${config.fieldPath}' is missing`,
    actionRequired: "Add required field to manifest"
  };
}
```

### Pattern 2: URL Validation with HTTP Check

```javascript
// Validate URL reachability
try {
  const response = await axios.head(url, { timeout: 10000 });
  
  if (response.status === 200) {
    return {
      status: TestStatus.PASS,
      finding: `URL is reachable (HTTP ${response.status})`
    };
  }
} catch (error) {
  return {
    status: TestStatus.FAIL,
    finding: `URL not reachable: ${error.message}`,
    actionRequired: "Fix or update URL in manifest"
  };
}
```

### Pattern 3: Interactive Validation with Prompts

```javascript
// Manual verification with user prompt
const answer = await inquirer.prompt([{
  type: 'list',
  name: 'result',
  message: test.testName,
  choices: ['PASS', 'FAIL', 'WARNING']
}]);

return {
  status: TestStatus[answer.result],
  finding: `Manual verification: ${answer.result}`,
  timestamp: this.getCurrentTimestamp()
};
```

### Pattern 4: Visual Validation with Screenshots

```javascript
// Capture screenshot for visual validation
const screenshotPath = await page.screenshot({
  path: `./screenshots/${test.testId}.png`
});

return {
  status: TestStatus.WARNING,  // Visual issues are warnings
  finding: "Visual check required",
  evidence: `Screenshot saved: ${screenshotPath}`,
  attachments: [screenshotPath]
};
```

## Troubleshooting

### Issue: Tests Being Skipped

**Cause**: Validator not registered for test's validation method  
**Solution**: Register validator before executing validation

```javascript
// Check registered methods
console.log('Registered:', Array.from(engine.validators.keys()));

// Register missing validators
engine.registerValidator(new MissingValidator());
```

### Issue: Placeholders Not Resolving

**Cause**: Context not properly initialized  
**Solution**: Ensure ValidationContext has loaded metadata

```javascript
await context.loadMetadata();
const replaced = validator.replacePlaceholders('{{workloadName}}', context);
```

### Issue: Browser Hangs or Leaks

**Cause**: Browser not properly closed  
**Solution**: Use InteractiveBaseValidator base class

```javascript
// ✅ Base class handles lifecycle
class MyValidator extends InteractiveBaseValidator {
  // Browser automatically managed
}
```

### Issue: Validation Method Not Found

**Cause**: Method name mismatch between test config and validator  
**Solution**: Use exact method names from validator.getSupportedMethods()

```javascript
// Check validator's supported methods
const validator = new ManifestValidator();
console.log(validator.getSupportedMethods());
// Output: ['MANIFEST_VALIDATOR']
```

## Related Documentation

- **[Base Validator](./base_validator.js)** - Shared validator functionality
- **[Validation Engine](../orchestrators/validation_engine.js)** - Validator orchestration
- **[Validation Context](../orchestrators/validation_context.js)** - Context management
- **[Test Specifications](../_spec/)** - Test case templates
- **[Placeholder Guide](../../docs/ATTESTATION_PLACEHOLDER_EXAMPLES.md)** - Placeholder usage

## File Structure

```
validators/
├── README.md                           ← This file
├── VALIDATORS_REFERENCE.md             ← Complete reference (moved from docs/)
├── VALIDATORS_QUICK_REFERENCE.md       ← Quick lookup guide
├── base_validator.js                   ← Base class for all validators
├── interactive_base_validator.js       ← Base for browser-based validators
├── manifest_validator.js               ← Manifest field validation
├── link_validator.js                   ← URL validation
├── image_validator.js                  ← Single image validation
├── images_validator.js                 ← Multiple image validation
├── attestation_validator.js            ← Document attestation
├── manual_validator.js                 ← Interactive manual validation
├── ux_validator.js                     ← UX/visual validation
├── test_status.js                      ← Status constants
└── index.js                            ← Module exports
```

## Version History

### October 2025 - Current Version
- ✅ Unified placeholder system in BaseValidator
- ✅ ValidationContext helper properties (manifest, workloadId, itemName, itemId)
- ✅ UX validator returns WARNING instead of FAIL
- ✅ Attestation validator with placeholder support
- ✅ Enhanced documentation and examples
- ✅ Code consolidation (135+ lines removed from duplicates)

### September 2025
- ✅ Browser management unified in InteractiveBaseValidator
- ✅ Test-driven validation with _spec templates
- ✅ Evidence collection and status aggregation

---

**Last Updated**: October 19, 2025  
**Module Version**: 2.0  
**Documentation Status**: ✅ Complete
