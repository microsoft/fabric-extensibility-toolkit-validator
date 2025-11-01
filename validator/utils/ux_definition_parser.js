/**
 * UX Definition Parser
 * Parses UX_definitions.md and converts CSS requirements into test cases
 */
class UXDefinitionParser {
    constructor() {
        this.testCases = [];
    }

    /**
     * Parse UX definitions markdown file
     * @param {string} markdownContent - Content of UX_definitions.md
     * @returns {Array} - Array of parsed test cases
     */
    parseDefinitions(markdownContent) {
        const sections = this._splitIntoSections(markdownContent);
        
        for (const section of sections) {
            const testCase = this._parseSection(section);
            if (testCase) {
                this.testCases.push(testCase);
            }
        }
        
        return this.testCases;
    }

    /**
     * Split markdown into sections by headers
     * @param {string} content - Markdown content
     * @returns {Array} - Array of section objects
     * @private
     */
    _splitIntoSections(content) {
        const sections = [];
        // Normalize line endings (handle Windows \r\n)
        const normalizedContent = content.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
        const lines = normalizedContent.split('\n');
        let currentSection = null;
        let currentContent = [];

        for (const line of lines) {
            // Check if line is a header (## X.X.X or ## X.X)
            const headerMatch = line.match(/^##\s+(\d+\.\d+(?:\.\d+)?)\s+(.+?)\s*(?:\*\*<mark[^>]*>\[([^\]]+)\]<\/mark>\*\*)?$/);
            
            if (headerMatch) {
                // Save previous section
                if (currentSection) {
                    currentSection.content = currentContent.join('\n');
                    sections.push(currentSection);
                }
                
                // Start new section
                // Clean the name by removing markup
                const rawName = headerMatch[2];
                const cleanName = rawName.replace(/\*\*<mark[^>]*>.*?<\/mark>\*\*/g, '').trim();
                const requirement = headerMatch[3] || 'OPTIONAL';
                
                currentSection = {
                    id: headerMatch[1],
                    name: cleanName,
                    requirement: requirement,
                    content: '',
                };
                currentContent = [];
            } else if (currentSection) {
                currentContent.push(line);
            }
        }

        // Add last section
        if (currentSection) {
            currentSection.content = currentContent.join('\n');
            sections.push(currentSection);
        }

        return sections;
    }

    /**
     * Parse a single section into a test case
     * @param {Object} section - Section object
     * @returns {Object|null} - Test case object or null
     * @private
     */
    _parseSection(section) {
        const description = this._extractDescription(section.content);
        const cssSelectors = this._extractCSSSelectors(section.content);
        const supportingLink = this._extractSupportingLink(section.content);
        
        // Only create test case if CSS selectors are present
        if (!cssSelectors || cssSelectors.length === 0) {
            return null;
        }

        return {
            id: section.id,
            name: section.name,
            description,
            requirement: section.requirement,
            cssSelectors,
            supportingLink,
            validationMethod: 'CSS_VALIDATOR',
            category: this._determineCategory(section.id),
        };
    }

    /**
     * Extract description from section content
     * @param {string} content - Section content
     * @returns {string} - Description text
     * @private
     */
    _extractDescription(content) {
        // Updated to match ### Description format
        const descMatch = content.match(/###\s*Description\s*[:\n]+([\s\S]*?)(?=\n###\s*CSS|\n###\s*Supporting|$)/i);
        if (descMatch) {
            return descMatch[1].trim();
        }
        return '';
    }

    /**
     * Extract CSS selectors from section content
     * @param {string} content - Section content
     * @returns {Array} - Array of CSS selectors
     * @private
     */
    _extractCSSSelectors(content) {
        // Updated to match ### CSS format
        const cssMatch = content.match(/###\s*CSS\s*[:\n]+([\s\S]*?)(?=\n###\s*Supporting|\n###\s*Description|$)/i);
        if (!cssMatch) {
            return [];
        }

        const cssBlock = cssMatch[1].trim();
        const selectors = [];

        // Parse CSS selectors (handles multiple formats)
        const lines = cssBlock.split('\n');
        
        for (const line of lines) {
            const trimmed = line.trim();
            
            // Skip empty lines, HTML/style blocks, layout/style definitions, CSS properties, and color values
            if (!trimmed || 
                trimmed.startsWith('<') || 
                trimmed.startsWith('{') || 
                trimmed.startsWith('}') || 
                trimmed.includes('layout') || 
                trimmed.includes('style{') || 
                trimmed.includes('flex-shrink') ||
                trimmed.includes(':') && !trimmed.match(/^[\.\[\#]/) || // Skip property:value pairs unless it's a selector
                trimmed.includes('border-radius') ||
                trimmed.includes('background:') ||
                trimmed.includes('width:') ||
                trimmed.includes('height:') ||
                trimmed.includes('border:') ||
                trimmed.includes('padding:') ||
                trimmed.includes('margin:') ||
                trimmed.includes('display:') ||
                trimmed.includes('align-items:') ||
                trimmed.includes('gap:') ||
                trimmed.includes('box-shadow:') ||
                trimmed.match(/^[\d\s]+px/) || // Skip dimension values like "24px"
                trimmed.match(/^#[0-9A-F]{3,6}[;\),]/) || // Skip hex colors like #BBB); #FFF
                trimmed.match(/^rgba?\(/) // Skip rgba/rgb values
            ) {
                continue;
            }
            
            // Handle comma-separated selectors on a single line
            if (trimmed.includes(',')) {
                const parts = trimmed.split(',');
                for (const part of parts) {
                    const selector = part.trim().replace(/,$/, '').trim();
                    // Extract just the selector part before any space, comma, or brace
                    const selectorMatch = selector.match(/^([\.\[\#][\w\-\=\"\']+)/);
                    if (selectorMatch) {
                        const cleanSelector = selectorMatch[1];
                        // Validate it's a proper selector (no layout/style keywords)
                        if (!cleanSelector.includes('layout') && !cleanSelector.includes('style{')) {
                            selectors.push(cleanSelector);
                        }
                    }
                }
            } else {
                // Single selector on a line - extract just the selector part
                const selectorMatch = trimmed.match(/^([\.\[\#][\w\-\=\"\']+)/);
                if (selectorMatch) {
                    const selector = selectorMatch[1];
                    // Validate it's a proper selector
                    if (!selector.includes('layout') && !selector.includes('style{')) {
                        selectors.push(selector);
                    }
                }
            }
        }

        return selectors;
    }

    /**
     * Extract supporting link from section content
     * @param {string} content - Section content
     * @returns {string} - Supporting link URL
     * @private
     */
    _extractSupportingLink(content) {
        // Updated to match ### Supporting Link format
        const linkMatch = content.match(/###\s*Supporting Link\s*[:\n]+(?:\[.*?\]\()?([^\)\s\n]+)(?:\))?/i);
        if (linkMatch) {
            return linkMatch[1].trim();
        }
        return '';
    }

    /**
     * Determine category from test ID
     * @param {string} id - Test ID (e.g., "1.3.2")
     * @returns {string} - Category name
     * @private
     */
    _determineCategory(id) {
        const parts = id.split('.');
        const majorCategory = parts[0];
        const minorCategory = parts[1];

        const categoryMap = {
            '1.1': 'Item General',
            '1.2': 'Item Creation Flow',
            '1.3': 'Ribbon',
            '1.4': 'Canvas',
            '1.5': 'Navigation',
            '1.6': 'Popup Dialogs',
            '1.7': 'Other UX Requirements',
        };

        const key = `${majorCategory}.${minorCategory}`;
        return categoryMap[key] || 'General';
    }

    /**
     * Convert test cases to JSON format for _spec files
     * @returns {Array} - Array of test case objects in _spec format
     */
    toSpecFormat() {
        return this.testCases.map(tc => ({
            name: `${tc.id} ${tc.name}`,
            description: tc.description,
            category: tc.category,
            requirement: tc.requirement,
            validation: {
                methods: {
                    CSS_VALIDATOR: {
                        enabled: true,
                        config: {
                            cssSelectors: tc.cssSelectors,
                            supportingLink: tc.supportingLink,
                        },
                    },
                },
            },
        }));
    }

    /**
     * Generate a complete test specification file
     * @param {string} workloadName - Name of the workload
     * @param {string} targetURL - Target URL for validation
     * @returns {Object} - Complete test specification
     */
    generateTestSpec(workloadName, targetURL) {
        return {
            workload: workloadName,
            targetURL,
            testCases: this.toSpecFormat(),
            metadata: {
                generated: new Date().toISOString(),
                source: 'UX_definitions.md',
                validator: 'CSS_VALIDATOR',
                totalTests: this.testCases.length,
            },
        };
    }

    /**
     * Filter test cases by requirement level
     * @param {string} level - Requirement level (REQUIRED, OPTIONAL, NOT SUPPORTED)
     * @returns {Array} - Filtered test cases
     */
    filterByRequirement(level) {
        return this.testCases.filter(tc => tc.requirement === level);
    }

    /**
     * Filter test cases by category
     * @param {string} category - Category name
     * @returns {Array} - Filtered test cases
     */
    filterByCategory(category) {
        return this.testCases.filter(tc => tc.category === category);
    }

    /**
     * Get summary statistics
     * @returns {Object} - Summary stats
     */
    getSummary() {
        const byRequirement = {
            REQUIRED: this.filterByRequirement('REQUIRED').length,
            OPTIONAL: this.filterByRequirement('OPTIONAL').length,
            'NOT SUPPORTED': this.filterByRequirement('NOT SUPPORTED').length,
        };

        const byCategory = {};
        for (const tc of this.testCases) {
            byCategory[tc.category] = (byCategory[tc.category] || 0) + 1;
        }

        return {
            total: this.testCases.length,
            byRequirement,
            byCategory,
        };
    }
}

module.exports = UXDefinitionParser;
