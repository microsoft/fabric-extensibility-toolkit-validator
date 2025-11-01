# Fabric Workload Validator Architecture

## 🚨 Implementation Status

**Current Status:** 🎉 Framework 100% COMPLETE! ✅

📖 **Quick Start:**
- **[QUICK_START.md](./QUICK_START.md)** - Get started with the validator
- **[MISSING_COMPONENTS.md](./MISSING_COMPONENTS.md)** - Complete component reference (all implemented!)
- **[WORKFLOW_STATUS.md](./WORKFLOW_STATUS.md)** - Complete workflow diagram

**All Components Implemented:** Individual validators, ADO integration, report generation, email notifications, manifest downloader, item extractor, folder structure, state manager, **and main CLI orchestrator!**

---

## Overview
This is a modular, maintainable validator system for Microsoft Fabric workloads and items. The architecture is designed for clarity, reusability, and extensibility.

## Architecture Principles

### 1. **Separation of Concerns**
- **Validators**: Independent modules for specific validation types (manifest, links, attestation, UX, etc.)
- **Orchestrators**: Coordinate multiple validators to complete full validation workflows
- **Reporters**: Generate results in various formats (JSON, HTML, PDF)
- **Spec**: Test case definitions and validation requirements

### 2. **Modularity**
- Each validator is self-contained and can be used independently
- Validators expose consistent interfaces for integration
- Easy to add new validators without modifying existing code

### 3. **Testability**
- All validators have corresponding test suites
- Mock data available for testing without live dependencies
- Integration tests validate end-to-end workflows

## Directory Structure

```
validator/
├── _spec/                             # Test case definitions
│   ├── Testcases_Workload.json       # Workload-level test specifications
│   └── Testcases_Item.json           # Item-level test specifications
│
├── validators/                        # Independent validation modules
│   ├── attestation/                  # Attestation document validation
│   ├── icons/                        # Icon and visual asset validation
│   ├── links/                        # URL and link validation
│   │   ├── validator_links.js        # Core link validator
│   │   ├── validator_links_test.js   # Unit tests
│   │   └── README.md                 # Documentation
│   ├── manifest/                     # Manifest structure validation
│   └── ux/                          # UX/UI compliance validation
│
├── orchestrators/                    # Workflow coordinators
│   ├── workload_validator.js        # Complete workload validation
│   ├── item_validator.js            # Complete item validation
│   └── validation_engine.js         # Core orchestration engine
│
├── report/                           # Result generation
│   ├── json_reporter.js             # JSON output
│   ├── html_reporter.js             # HTML output
│   └── pdf_reporter.js              # PDF output
│
├── ado/                              # Azure DevOps integration
│   ├── ado_client.js                # ADO API wrapper
│   └── ado_reporter.js              # ADO comment generator
│
└── utils/                            # Shared utilities
    ├── logger.js                    # Logging utilities
    ├── file_manager.js              # File operations
    └── config_loader.js             # Configuration management
```

## Validator Interface

All validators must implement this consistent interface:

```javascript
class BaseValidator {
    constructor(config) {
        this.config = config;
    }

    /**
     * Validate a single test case
     * Writes result directly to testCase.validation.methods[method].result
     * @param {Object} testCase - Test case from spec
     * @param {Object} data - Input data (manifest, URLs, etc.)
     * @returns {Promise<void>}
     */
    async validate(testCase, data) {
        // Implementation writes directly to testCase object
    }

    /**
     * Validate multiple test cases
     * Results written directly to testCase objects
     * @param {Array} testCases - Array of test cases
     * @param {Object} data - Input data
     * @returns {Promise<void>}
     */
    async validateBatch(testCases, data) {
        // Implementation writes directly to testCase objects
    }

    /**
     * Implement validation logic (called by validate())
     * @param {Object} config - Method config from testCase
     * @param {ValidatorContext} context - Contains testCase, manifest, data
     * @returns {Promise<Object>} - Validation result
     */
    async performValidation(config, context) {
        // Return result object that will be written to testCase
        return {
            status: "PASS" | "FAIL" | "WARNING",
            extractedValue: "...",
            finding: "...",
            actionRequired: "...",
            evidence: {...}
        };
    }
}

// Result written to testCase structure
testCase.validation.methods[METHOD_NAME].result = {
    status: "PASS" | "FAIL" | "WARNING" | "PENDING",
    extractedValue: "...",
    finding: "...",
    actionRequired: "...",
    evidence: {...},
    validatedBy: "ValidatorName",
    timestamp: "2025-10-09T12:00:00.000Z",
    validationTime: 123 // ms
}

// Test-level status automatically updated based on all method results
testCase.status = "PASS" | "FAIL" | "WARNING" | "PENDING"
```

## Orchestrator Workflow

```javascript
// Example: Workload Validation Orchestrator
class WorkloadValidator {
    constructor() {
        this.validators = {
            manifest: new ManifestValidator(),
            links: new LinkValidator(),
            attestation: new AttestationValidator(),
            ux: new UXValidator()
        };
    }

    async validateWorkload(workloadData, testSpec) {
        // 1. Load test cases from spec
        const testCases = this.loadTestCases(testSpec);
        
        // 2. Group test cases by validation method
        const grouped = this.groupByMethod(testCases);
        
        // 3. Run validators in parallel where possible
        const results = await this.runValidators(grouped, workloadData);
        
        // 4. Aggregate results
        return this.aggregateResults(results);
    }
}
```

## Usage Examples

### Validate Single Test Case

```javascript
const { LinkValidator } = require('./validators');
const testSpec = require('./_spec/Testcases_Workload.json');

const validator = new LinkValidator();
const testCase = testSpec.testCases.businessRequirements['1.2.1'];

// Validate Test 1.2.1 - Terms of Use Link
// Result written directly to testCase.validation.methods.LINK.result
await validator.validate(testCase, {
    manifest: manifest,
    url: manifest.product.termsOfUse
});

// Access result from testCase
const result = testCase.validation.methods.LINK.result;
console.log(`Test ${testCase.testNumber}: ${testCase.status}`);
console.log(`Findings: ${result.findings.join('; ')}`);  // Array of findings
```

### Register Validators with Engine

```javascript
const ValidationEngine = require('./orchestrators/validation_engine');
const { ManifestValidator, LinkValidator, IconValidator } = require('./validators');

const engine = new ValidationEngine({ stage: 'Preview' });

// Register validators - engine reads supported method from each validator
engine.registerValidator(new ManifestValidator());
engine.registerValidator(new LinkValidator());
engine.registerValidator(new IconValidator());

// Run validation - results written to testCase objects
const report = await engine.validateAll(workloadData);
```

### Complete Workload Validation

```javascript
const WorkloadValidator = require('./orchestrators/workload_validator');

const validator = new WorkloadValidator({
    testSpec: './_spec/Testcases_Workload.json',
    outputDir: './Results',
    stage: 'Preview' // or 'GA'
});

// Results written directly to workloadData.workloadValidation.testCases
const results = await validator.validateWorkload({
    workloadId: 'MyWorkload.Product',
    manifest: manifestData,
    discoverData: discoverData
});

// Test statuses are in the testCase objects
results.testCases.forEach(testCase => {
    console.log(`${testCase.testNumber}: ${testCase.status}`);
});
```

## Configuration

### Validation Configuration
```javascript
{
    "stage": "Preview" | "GA",
    "validators": {
        "links": {
            "timeout": 30000,
            "retries": 3
        },
        "manifest": {
            "strictMode": true
        },
        "attestation": {
            "templatePath": "./templates/attestation.md"
        }
    },
    "output": {
        "formats": ["json", "html", "pdf"],
        "directory": "./Results"
    }
}
```

## Migration from Scripts

### Current Issues with scripts/ folder:
1. **Monolithic files**: Single files doing too many things
2. **Hard-coded logic**: Validation rules embedded in code
3. **Poor reusability**: Difficult to use validators independently
4. **Complex dependencies**: Tight coupling between components
5. **Testing challenges**: Hard to test individual components

### New validator/ architecture benefits:
1. ✅ **Modular validators**: Each validator is independent and focused
2. ✅ **Spec-driven**: Test cases defined in JSON, separate from code
3. ✅ **Consistent interfaces**: All validators follow same pattern
4. ✅ **Easy testing**: Each component can be tested in isolation
5. ✅ **Flexible orchestration**: Mix and match validators as needed

## Next Steps

1. **Create Base Validator Class** - Common functionality for all validators
2. **Implement Specific Validators** - Port logic from scripts/ with improvements
3. **Build Orchestration Engine** - Coordinate validators based on test specs
4. **Create Reporters** - Generate results in multiple formats
5. **Add Integration Tests** - Validate end-to-end workflows
6. **Documentation** - Complete API documentation for each component

## Development Guidelines

### Adding a New Validator
1. Create directory in `validators/`
2. Implement validator extending BaseValidator
3. Write unit tests
4. Update orchestrator to use new validator
5. Document validator capabilities

### Running Tests
```bash
# Run all validator tests
npm test

# Run specific validator tests
npm test -- validators/links

# Run integration tests
npm test -- integration
```

## References
- Spec files define WHAT to validate
- Validators define HOW to validate
- Orchestrators define WHEN to validate
- Reporters define HOW to present results
