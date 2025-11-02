# Microsoft Fabric Extensibility Toolkit Validator

A comprehensive validation tool for Microsoft Fabric workloads that helps publishers validate their workloads against Microsoft Fabric requirements before submitting for official certification.

## 🌐 For External Partners and Customers

This is the **public validation tool** for external partners and customers developing Fabric workloads.

> **Microsoft Internal Teams**: Please use `validator-internal/` instead which includes ADO integration and enhanced internal features.

## Overview

This repository contains a validation toolkit that workload creators can use to self-validate their Microsoft Fabric workloads. It's designed to help identify potential issues early in the development process, making the official validation process more likely to succeed.

> ⚠️ **Important**: Successful self-validation is no guarantee for passing official validation, but it significantly increases the likelihood of success by catching common issues early.

## Prerequisites

- **Node.js** (version 14 or higher)
- **Microsoft Fabric Account** with access to Fabric Workload Hub
- **Chrome/Chromium Browser** (for automated manifest download)
- **Workload Package** built using the [Microsoft Fabric Extensibility Toolkit](https://github.com/microsoft/fabric-extensibility-toolkit)
- **Published Workload** - Your workload must be published to a tenant before validation can begin

> 💡 **Best Practice**: Use a different tenant for validation than the one used for publishing. This allows you to experience what end users will see and provides a more realistic validation environment.

## Getting Started

### 1. Build Your Workload

First, create your workload using the official starter kit:

```bash
# Clone the Fabric Extensibility Toolkit (starter kit)
git clone https://github.com/microsoft/fabric-extensibility-toolkit.git

# Follow the toolkit documentation to build your workload
```

### 2. Install Dependencies

```bash
cd fabric-extensibility-toolkit-validator/validator
npm install
```

### 3. Basic Validation

Run a complete validation for your workload:

```bash
# Basic validation command
node index.js --workload-name "YourPublisher.YourWorkload" --workload-stage "Preview"

# Example with real workload
node index.js --workload-name "Contoso.DataProcessor" --workload-stage "Preview"

# For GA stage workloads
node index.js --workload-name "Contoso.DataProcessor" --workload-stage "GA"
```

> 📝 **Note**: Make sure you're logged into Microsoft Fabric in your browser before running validation, and ensure your workload is published and accessible in the target tenant.

## Command Line Options

| Option | Description | Example |
|--------|-------------|---------|
| `--workload-name` | Full workload name (Publisher.Product) | `"Contoso.DataProcessor"` |
| `--workload-stage` | Validation stage | `"Preview"` or `"GA"` |
| `--help` | Show help information | *(flag only)* |

## Validation Process

The validator runs through several stages:

1. **📥 Manifest Download** - Automatically downloads your workload manifest from Fabric Workload Hub
2. **🔍 Test Discovery** - Identifies applicable test cases based on your workload type
3. **⚡ Test Execution** - Runs validation tests across multiple categories:
   - **Product Tests** - Core functionality and compliance
   - **UX Tests** - User experience and interface validation  
   - **Engineering Tests** - Technical implementation checks
4. **📊 Report Generation** - Creates comprehensive reports in multiple formats

## Output Structure

After validation, you'll find results in the `Results` directory:

```
Results/
├── YourPublisher.YourWorkload/
│   └── Preview/
│       └── [ValidationID]/
│           ├── YourPublisher.YourWorkload_Metadata.json
│           ├── YourPublisher.YourWorkload_Manifest.json
│           ├── YourPublisher.YourWorkload_Workload_Tests.json
│           ├── YourPublisher.YourWorkload.Item_Item_Tests.json
│           ├── Reports/
│           │   ├── ValidationReport.md
│           │   ├── ValidationReport.html
│           │   └── ValidationReport.pdf
│           └── _metadata/
│               ├── comments.json
│               ├── attachments/
│               └── history/
```

## Test Categories

### Product Tests (WLD_*)
- Manifest structure and completeness
- Metadata validation
- Compliance requirements
- Documentation standards

### UX Tests (ITM_*)
- User interface guidelines
- Accessibility requirements
- Visual design standards
- User experience flows

### Engineering Tests
- Technical implementation
- Performance requirements
- Security standards
- Integration compliance

## Integration with Fabric Extensibility Toolkit

This validator is designed to work seamlessly with workloads built using the [Microsoft Fabric Extensibility Toolkit](https://github.com/microsoft/fabric-extensibility-toolkit):

1. **Build** your workload using the toolkit templates and guidelines
2. **Deploy** to your development/staging environment
3. **Validate** using this toolkit to identify issues
4. **Iterate** on your workload based on validation feedback
5. **Submit** for official Microsoft validation

## Common Validation Scenarios

### New Workload Validation

```bash
# Complete validation for a new workload
node index.js --workload-name "MyCompany.NewWorkload" --workload-stage "Preview"
```

### Pre-Submission Validation

```bash
# Complete validation before official submission
node index.js --workload-name "MyCompany.ReadyWorkload" --workload-stage "GA"
```

## Troubleshooting

### Browser Issues
- Ensure Chrome/Chromium is installed and accessible
- Make sure you're logged into Microsoft Fabric in your browser
- Check network connectivity to Fabric services

### Manifest Download Issues
- Verify workload name matches exactly (case-sensitive)
- Ensure workload is deployed and accessible in Fabric Workload Hub
- Check authentication and permissions

### Test Execution Issues
- Review validation logs in the Results directory
- Check individual test case documentation in `validator/validators/`
- Verify all required workload assets are accessible

## Contributing

This tool is designed to help the Fabric community build better workloads. For issues, feature requests, or contributions, please follow the standard GitHub contribution process.

## Documentation

- **Detailed Documentation**: See `validator/README.md` for comprehensive technical documentation
- **Test Case Reference**: See `validator/validators/VALIDATORS_REFERENCE.md` for all test cases
- **Starter Kit**: Visit [Microsoft Fabric Extensibility Toolkit](https://github.com/microsoft/fabric-extensibility-toolkit) for workload development

## Support

For questions about:
- **Workload Development**: Use the [Fabric Extensibility Toolkit](https://github.com/microsoft/fabric-extensibility-toolkit)
- **Validation Issues**: Check the validator documentation or open an issue
- **Official Certification**: Contact the Microsoft Fabric certification team

---

**Related Repositories:**
- [Microsoft Fabric Extensibility Toolkit](https://github.com/microsoft/fabric-extensibility-toolkit) - Official starter kit for building Fabric workloads