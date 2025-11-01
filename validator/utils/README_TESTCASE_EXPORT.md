# Microsoft Learn Content Generator

## Overview
Generates customer-facing documentation for Microsoft Learn from test case specifications and other sources. Supports multiple content types including publishing requirements and vendor attestation documents.

## Quick Start

### Generate Publishing Requirements
```powershell
node validator/utils/mslearn_content_generator.js
```

This command will:
1. Read test cases from `specifications/testcases/`
   - `Testcases_Workload.json` (Workload validation requirements)
   - `Testcases_Item.json` (Item validation requirements)
2. Generate clean, customer-friendly Markdown files
3. Save to `Results/_publicDocs/`

## Output Files

### Generated Documentation

| File | Description | Requirements | Size |
|------|-------------|------------|------|
| **publishing-requirements-workload.md** | Publishing requirements for Fabric workloads | ~60 requirements | ~27 KB |
| **publishing-requirements-item.md** | Publishing requirements for Fabric items | ~45 requirements | ~16 KB |

### Output Location
```
Results/_publicDocs/
├── publishing-requirements-workload.md
└── publishing-requirements-item.md
```

## Document Structure

Each generated markdown file includes:
- **Header** with version date and status
- **Category Sections** organized by requirement type
- **Requirement Entries** with:
  - Requirement number and name
  - Description
  - Validation methods (customer-relevant only)
  - Reference links (if applicable)
  - Stage requirements table (Preview vs GA)

### Example Requirement Entry
```markdown
### 1.1 - Value To Customers

Workload must clearly articulate its value proposition, benefits, and use cases to help customers understand how it solves their business problems

**Stage Requirements:**

| Preview | General Availability |
|---------|---------------------|
| ✅ Required | ✅ Required |

---
```

## Content Types Supported

### Publishing Requirements (Default)
Generates publishing requirements for Microsoft Fabric workloads and items.

**Workload Requirements**
1. **Business Requirements** - Value proposition, marketplace, documentation
2. **Technical Requirements** - Architecture, integration, deployment
3. **Design/UX Requirements** - Visual design, branding, user experience
4. **Security & Compliance** - Data protection, authentication, privacy
5. **Support Requirements** - Documentation, help resources, contact info
6. **Fabric Features** - Platform integration features

**Item Requirements**
1. **General Requirements** - Naming, icons, metadata
2. **Item Creation Flow** - Creation experience, workspace integration
3. **Ribbon & Toolbar** - Editor ribbon, toolbar design
4. **Canvas & Editor** - Editor UI components, canvas design
5. **Navigation** - Item navigation, view switching
6. **Popup Dialogs** - Modal windows, dialog design
7. **Other UX Requirements** - Settings, monitoring, context menus

### Vendor Attestation (Future)
Template documents for vendor attestation processes.

## Usage Scenarios

### When to Generate

✅ **Generate when:**
- Test case specifications have been updated
- Creating customer documentation packages
- Preparing for Microsoft Learn publication
- Publishing validation requirements to external teams
- Quarterly documentation updates

### Microsoft Learn Publication

Documents generated in `Results/_publicDocs/` are published to **Microsoft Learn** as official Fabric workload publishing requirements:
- **Platform**: learn.microsoft.com
- **Audience**: External partners, ISVs, Microsoft Fabric workload publishers
- **Quality Standards**: Must meet Microsoft Learn content guidelines

### Automation Opportunities

Consider running this generator:
- **After JSON updates** - Part of validation template sync process
- **In CI/CD pipeline** - Automatic documentation generation
- **Before releases** - Ensure customer docs are current
- **On schedule** - Regular documentation refreshes

## File Locations

### Source Files (Input)
```
specifications/testcases/
├── Testcases_Workload.json  ← Workload test definitions
└── Testcases_Item.json       ← Item test definitions
```

### Generated Files (Output)
```
Results/_publicDocs/
├── publishing-requirements-workload.md  ← Generated workload requirements
└── publishing-requirements-item.md       ← Generated item requirements
```

### Generator Script
```
validator/utils/
└── mslearn_content_generator.js  ← Content generator utility
```

## Features

### Automatic Processing
- ✅ Loads category metadata from JSON
- ✅ Sorts requirements by test number (1.1, 1.2, 1.2.1, etc.)
- ✅ Generates proper Markdown formatting
- ✅ Creates stage requirement tables (Preview vs GA)
- ✅ Includes reference links where applicable
- ✅ Adds version dates and footers
- ✅ Filters validation methods (customer-relevant only)

### Customer-Friendly Format
- Clean, readable Markdown suitable for Microsoft Learn
- Professional formatting with consistent structure
- Clear requirement status indicators (✅/⚠️)
- Organized by logical categories
- Includes descriptions and references
- Only shows customer-relevant validation methods (Attestation, UX, Manifest)

### Extensible Architecture
- Support for multiple content types
- Easy addition of new content generators
- Modular design for maintainability

## Customization

### Modifying Output Format
Edit `mslearn_content_generator.js` methods:
- `generateTestCaseEntry()` - Change requirement format
- `generateCategorySection()` - Modify category layout
- `generateMarkdownHeader()` - Update header/footer
- `generateMarkdownFooter()` - Change footer content

### Adding New Content Types
1. Add new method in `mslearn_content_generator.js` (e.g., `generateVendorAttestation()`)
2. Update `execute()` method to handle new content type
3. Add npm script for convenient access

### Adding New Categories
1. Update JSON files with new category metadata
2. Add category key to generator's category arrays
3. Run generator - new categories automatically included

## Troubleshooting

### Common Issues

**File not found errors:**
```powershell
# Ensure you're in the project root directory
cd C:\Dev\Fabric\CustomWorkloadsValidation
node validator/utils/mslearn_content_generator.js
```

**Permission errors:**
```powershell
# Check Results/_publicDocs/ folder permissions
# Folder is created automatically if it doesn't exist
```

**JSON parse errors:**
- Validate JSON syntax in source testcase files
- Use JSON linter before running generator

## Integration

### NPM Scripts
Available in `validator/package.json`:
```json
{
  "scripts": {
    "generate:customer-guidelines": "node --no-deprecation utils/mslearn_content_generator.js",
    "generate:mslearn": "node --no-deprecation utils/mslearn_content_generator.js",
    "generate:mslearn:publishing": "node --no-deprecation utils/mslearn_content_generator.js publishing-requirements",
    "generate:mslearn:attestation": "node --no-deprecation utils/mslearn_content_generator.js vendor-attestation",
    "generate:mslearn:all": "node --no-deprecation utils/mslearn_content_generator.js all"
  }
}
```

Run with:
```powershell
npm run generate:customer-guidelines  # Generate publishing requirements
npm run generate:mslearn              # Default generation
npm run generate:mslearn:publishing   # Explicit publishing requirements
npm run generate:mslearn:all          # All content types
```

### CI/CD Integration
```yaml
# Example GitHub Actions workflow
- name: Generate Microsoft Learn Content
  run: npm run generate:customer-guidelines
  
- name: Commit Updated Docs
  run: |
    git add Results/_publicDocs/*.md
    git commit -m "docs: update Microsoft Learn publishing requirements"
    git push
```

## Version History

- **v1.5 (2025-10-18)**: Refactored to `mslearn_content_generator.js` with extensible architecture
  - Renamed to Microsoft Learn Content Generator
  - Added support for multiple content types
  - Updated output directory to `_publicDocs`
  - Updated file naming to `publishing-requirements-[item|workload].md`
  - Changed terminology from "test cases" to "requirements"
  - Added Microsoft Learn publication documentation
- **v1.0 (2025-10-17)**: Initial implementation as `testcase_to_markdown_converter.js`
  - Basic test case to markdown conversion
  - Output to `_customerGuidelines/`

## Related Documentation

- `specifications/testcases/` - Source test case definitions
- `docs/` - Technical documentation for validators
- `Results/_publicDocs/` - Generated customer documentation (published to Microsoft Learn)
- `Results/_publicDocs/README.md` - Documentation for public docs directory
- `Results/_publicDocs/MICROSOFT_LEARN_PUBLICATION.md` - Microsoft Learn publication guide
- `.github/copilot-instructions.md` - Bot instructions for using generator

---

**Status**: ✅ ACTIVE  
**Tool**: `mslearn_content_generator.js`  
**Maintainer**: Fabric Workload Validation Team  
**Last Updated**: October 18, 2025
