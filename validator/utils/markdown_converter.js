/**
 * Centralized Markdown to HTML Converter
 * 
 * Provides consistent markdown-to-HTML conversion across the entire application.
 * Used by email notifications, PDF reports, and HTML report generation.
 * 
 * Features:
 * - Headers (h1-h6)
 * - Bold and italic text
 * - Links with styling
 * - Inline code
 * - Unordered lists (-, *, •)
 * - Ordered lists (1. 2. 3.)
 * - Horizontal rules
 * - Blockquotes and GitHub-style alerts
 * - Paragraphs with proper spacing
 * 
 * @module markdown_converter
 */

class MarkdownConverter {
    /**
     * Convert Markdown to HTML with optional styling mode
     * @param {string} markdown - Markdown content to convert
     * @param {object} options - Conversion options
     * @param {string} options.mode - 'email' or 'pdf' (affects styling)
     * @param {boolean} options.includeAlerts - Include GitHub-style alerts (default: true)
     * @returns {string} - HTML content
     */
    static toHtml(markdown, options = {}) {
        const { mode = 'email', includeAlerts = true } = options;
        
        // Normalize line endings (Windows \r\n to Unix \n)
        let html = markdown.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

        // Process GitHub-style alerts FIRST if enabled (before HTML escaping to preserve formatting)
        let alertPlaceholders = [];
        if (includeAlerts) {
            const alertResult = this._convertAlerts(html);
            html = alertResult.html;
            alertPlaceholders = alertResult.placeholders;
        }

        // Process tables SECOND (before HTML escaping to preserve pipe characters)
        const tableResult = this._convertTables(html);
        html = tableResult.html;
        const tablePlaceholders = tableResult.placeholders;

        // Process lists BEFORE HTML escaping so markdown formatting works
        const listResult = this._convertLists(html, mode);
        html = listResult.html;
        const listPlaceholders = listResult.placeholders;

        // Escape HTML entities (protect from XSS)
        html = html.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

        // Convert headers with automatic anchor IDs (GitHub-style slugs)
        // This enables internal linking to work in MD, HTML, and PDF
        html = html.replace(/^######\s+(.+)$/gm, (match, text) => {
            const id = this._generateSlug(text);
            return `<h6 id="${id}">${text}</h6>`;
        });
        html = html.replace(/^#####\s+(.+)$/gm, (match, text) => {
            const id = this._generateSlug(text);
            return `<h5 id="${id}">${text}</h5>`;
        });
        html = html.replace(/^####\s+(.+)$/gm, (match, text) => {
            const id = this._generateSlug(text);
            return `<h4 id="${id}">${text}</h4>`;
        });
        html = html.replace(/^###\s+(.+)$/gm, (match, text) => {
            const id = this._generateSlug(text);
            return `<h3 id="${id}">${text}</h3>`;
        });
        html = html.replace(/^##\s+(.+)$/gm, (match, text) => {
            const id = this._generateSlug(text);
            return `<h2 id="${id}">${text}</h2>`;
        });
        html = html.replace(/^#\s+(.+)$/gm, (match, text) => {
            const id = this._generateSlug(text);
            return `<h1 id="${id}">${text}</h1>`;
        });

        // Convert bold (**text** or __text__ -> <strong>text</strong>)
        html = html.replace(/(\*\*|__)(.+?)\1/g, '<strong>$2</strong>');

        // Convert italic (*text* or _text_ -> <em>text</em>)
        html = html.replace(/(\*|_)(.+?)\1/g, '<em>$2</em>');

        // Convert links [text](url) -> <a href="url">text</a>
        const linkStyle = mode === 'email' 
            ? 'color: #0078D4; text-decoration: none;' 
            : '';
        html = html.replace(/\[([^\]]+)\]\(([^)]+)\)/g, `<a href="$2" style="${linkStyle}">$1</a>`);

        // Convert inline code `code` -> <code>code</code>
        const codeStyle = mode === 'email'
            ? 'background: #f4f4f4; padding: 2px 6px; border-radius: 3px; font-family: Consolas, monospace;'
            : 'background: #f3f2f1; padding: 2px 6px; border-radius: 3px; font-family: Consolas, monospace;';
        html = html.replace(/`([^`]+)`/g, `<code style="${codeStyle}">$1</code>`);

        // Convert horizontal rules (---, ___, ***) to <hr>
        const hrStyle = mode === 'email'
            ? 'border: none; border-top: 1px solid #ddd; margin: 20px 0;'
            : '';
        html = html.replace(/^[\s]*[-_*]{3,}[\s]*$/gm, `<hr style="${hrStyle}">`);

        // Now handle paragraphs more intelligently
        // Split into lines and process based on context
        const lines = html.split('\n');
        const processedLines = [];
        let inParagraph = false;
        let paragraphBuffer = [];

        for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            const trimmed = line.trim();

            // Empty line - close any open paragraph
            if (!trimmed) {
                if (inParagraph && paragraphBuffer.length > 0) {
                    const pStyle = mode === 'email' ? 'margin: 10px 0;' : '';
                    processedLines.push(`<p style="${pStyle}">${paragraphBuffer.join('<br>')}</p>`);
                    paragraphBuffer = [];
                    inParagraph = false;
                }
                processedLines.push('');
                continue;
            }

            // HTML tags or list/table/alert placeholders - close paragraph and add directly
            if (trimmed.match(/^<[h1-6|hr|ul|ol|div]|LISTPLACEHOLDER|TABLEPLACEHOLDER|ALERTPLACEHOLDER/)) {
                if (inParagraph && paragraphBuffer.length > 0) {
                    const pStyle = mode === 'email' ? 'margin: 10px 0;' : '';
                    processedLines.push(`<p style="${pStyle}">${paragraphBuffer.join('<br>')}</p>`);
                    paragraphBuffer = [];
                    inParagraph = false;
                }
                processedLines.push(line);
                continue;
            }

            // Regular text line - add to paragraph buffer
            paragraphBuffer.push(line);
            inParagraph = true;
        }

        // Close any remaining paragraph
        if (inParagraph && paragraphBuffer.length > 0) {
            const pStyle = mode === 'email' ? 'margin: 10px 0;' : '';
            processedLines.push(`<p style="${pStyle}">${paragraphBuffer.join('<br>')}</p>`);
        }

        html = processedLines.join('\n');

        // NOW restore placeholders with actual HTML (after paragraph processing)
        // Restore alerts first
        alertPlaceholders.forEach(({ placeholder, html: alertHtml }) => {
            html = html.replace(placeholder, alertHtml);
        });
        
        // Restore tables
        tablePlaceholders.forEach(({ placeholder, html: tableHtml }) => {
            html = html.replace(placeholder, tableHtml);
        });
        
        // Then restore lists
        listPlaceholders.forEach(({ placeholder, html: listHtml }) => {
            html = html.replace(placeholder, listHtml);
        });

        // Clean up empty paragraphs and extra whitespace
        html = html.replace(/<p[^>]*>\s*<\/p>/g, '');
        html = html.replace(/\n{3,}/g, '\n\n');

        return html;
    }

    /**
     * Convert GitHub-style alerts (> [!TIP], > [!WARNING], etc.)
     * @private
     * @returns {object} - { html, placeholders } where placeholders array contains replacement info
     */
    static _convertAlerts(html) {
        const alertPlaceholders = [];
        let alertPlaceholderIndex = 0;
        
        html = html.replace(/^> \[!TIP\]\s*\n((?:^>.*$\n?)+)/gm, (match, content) => {
            let cleanContent = content.replace(/^> ?/gm, '').trim();
            // Convert markdown formatting inside alert content
            cleanContent = this._convertInlineFormatting(cleanContent);
            const alertHtml = `<div class="alert alert-tip" style="background-color: #d4edda; border-left: 4px solid #28a745; padding: 15px; margin: 20px 0; border-radius: 4px;">\n${cleanContent}\n</div>`;
            const placeholder = `ALERTPLACEHOLDER${alertPlaceholderIndex}ALERTPLACEHOLDER`;
            alertPlaceholders.push({ placeholder, html: alertHtml });
            alertPlaceholderIndex++;
            return placeholder;
        });
        
        html = html.replace(/^> \[!WARNING\]\s*\n((?:^>.*$\n?)+)/gm, (match, content) => {
            let cleanContent = content.replace(/^> ?/gm, '').trim();
            // Convert markdown formatting inside alert content
            cleanContent = this._convertInlineFormatting(cleanContent);
            const alertHtml = `<div class="alert alert-warning" style="background-color: #fff3cd; border-left: 4px solid #ffc107; padding: 15px; margin: 20px 0; border-radius: 4px;">\n${cleanContent}\n</div>`;
            const placeholder = `ALERTPLACEHOLDER${alertPlaceholderIndex}ALERTPLACEHOLDER`;
            alertPlaceholders.push({ placeholder, html: alertHtml });
            alertPlaceholderIndex++;
            return placeholder;
        });
        
        html = html.replace(/^> \[!CAUTION\]\s*\n((?:^>.*$\n?)+)/gm, (match, content) => {
            let cleanContent = content.replace(/^> ?/gm, '').trim();
            // Convert markdown formatting inside alert content
            cleanContent = this._convertInlineFormatting(cleanContent);
            const alertHtml = `<div class="alert alert-caution" style="background-color: #f8d7da; border-left: 4px solid #dc3545; padding: 15px; margin: 20px 0; border-radius: 4px;">\n${cleanContent}\n</div>`;
            const placeholder = `ALERTPLACEHOLDER${alertPlaceholderIndex}ALERTPLACEHOLDER`;
            alertPlaceholders.push({ placeholder, html: alertHtml });
            alertPlaceholderIndex++;
            return placeholder;
        });
        
        return { html, placeholders: alertPlaceholders };
    }

    /**
     * Convert Markdown tables to HTML tables
     * Must be called BEFORE HTML escaping to preserve pipe characters
     * @private
     * @returns {object} - { html, placeholders } where placeholders array contains replacement info
     */
    static _convertTables(html) {
        const tableRegex = /\|(.+)\|\n\|[-:\s|]+\|\n((?:\|.+\|\n?)+)/g;
        const tablePlaceholders = [];
        let tablePlaceholderIndex = 0;
        
        html = html.replace(tableRegex, (match, header, rows) => {
            // Process header cells - convert markdown formatting
            const headerCells = header.split('|').map(c => c.trim()).filter(c => c).map(c => {
                const formatted = this._convertInlineFormatting(c);
                return `<th>${formatted}</th>`;
            }).join('');
            
            // Process body rows - convert markdown formatting in each cell
            const bodyRows = rows.trim().split('\n').map(row => {
                const cells = row.split('|').map(c => c.trim()).filter(c => c).map(c => {
                    const formatted = this._convertInlineFormatting(c);
                    return `<td>${formatted}</td>`;
                }).join('');
                return `<tr>${cells}</tr>`;
            }).join('\n');
            
            const tableHtml = `<table>\n<thead><tr>${headerCells}</tr></thead>\n<tbody>\n${bodyRows}\n</tbody>\n</table>`;
            // Use a placeholder that won't be affected by HTML escaping (using only alphanumeric and underscore)
            const placeholder = `TABLEPLACEHOLDER${tablePlaceholderIndex}TABLEPLACEHOLDER`;
            tablePlaceholders.push({ placeholder, html: tableHtml });
            tablePlaceholderIndex++;
            return placeholder;
        });
        
        // Return html and placeholders for later restoration
        return { html, placeholders: tablePlaceholders };
    }

    /**
     * Convert lists (both unordered and ordered) using placeholder system
     * to protect them from paragraph processing
     * @private
     * @returns {object} - { html, placeholders } where placeholders array contains replacement info
     */
    static _convertLists(html, mode) {
        const listPlaceholders = [];
        let placeholderIndex = 0;

        const listStyle = mode === 'email'
            ? 'margin: 10px 0; padding-left: 30px;'
            : '';

        // Convert unordered lists (-, *, •)
        // Match consecutive lines that start with list markers
        html = html.replace(/(^[\s]*[-*•]\s+.+$(\n|$))+/gm, (match) => {
            const items = match.trim().split('\n').filter(line => line.trim());
            const listItems = items.map(line => {
                const content = line.replace(/^[\s]*[-*•]\s+/, '');
                // Process markdown formatting in list item content
                const formatted = this._convertInlineFormatting(content);
                return `<li>${formatted}</li>`;
            }).join('\n');
            const ulStyle = mode === 'email' 
                ? `${listStyle} list-style-type: disc;`
                : listStyle;
            const listHtml = `<ul style="${ulStyle}">\n${listItems}\n</ul>`;
            const placeholder = `LISTPLACEHOLDER${placeholderIndex}LISTPLACEHOLDER`;
            listPlaceholders.push({ placeholder, html: listHtml });
            placeholderIndex++;
            return placeholder;
        });

        // Convert ordered lists (1. 2. 3.)
        // Split entire text into blocks and process numbered lists
        const orderedListRegex = /^(\d+)\.\s+(.+)$/gm;
        const hasOrderedLists = orderedListRegex.test(html);
        
        if (hasOrderedLists) {
            // Reset regex after test
            orderedListRegex.lastIndex = 0;
            
            const lines = html.split('\n');
            const result = [];
            let inList = false;
            let listItems = [];
            let currentItem = '';
            
            for (let i = 0; i < lines.length; i++) {
                const line = lines[i];
                const match = line.match(/^(\d+)\.\s+(.+)$/);
                const isIndented = line.match(/^[\s]+\S/); // Line starts with spaces followed by non-space
                const isBlank = line.trim() === '';
                
                if (match) {
                    // This is a numbered list item
                    if (!inList) {
                        inList = true;
                        listItems = [];
                    } else if (currentItem) {
                        // Save previous item
                        listItems.push(currentItem.trim());
                    }
                    currentItem = match[2]; // The content after "1. "
                } else if (inList && (isIndented || isBlank)) {
                    // Indented line or blank line within a list - add to current item
                    if (isIndented && currentItem) {
                        currentItem += '\n' + line.trim();
                    }
                    // Blank lines within a list are ignored (don't break the list)
                } else {
                    // Not a numbered line and not indented - end of list
                    if (inList) {
                        // Save last item
                        if (currentItem) {
                            listItems.push(currentItem.trim());
                        }
                        // End of list - output the collected items
                        const formattedItems = listItems.map(content => {
                            const formatted = this._convertInlineFormatting(content);
                            return `<li>${formatted}</li>`;
                        }).join('\n');
                        const listHtml = `<ol style="${listStyle}">\n${formattedItems}\n</ol>`;
                        const placeholder = `LISTPLACEHOLDER${placeholderIndex}LISTPLACEHOLDER`;
                        listPlaceholders.push({ placeholder, html: listHtml });
                        result.push(placeholder);
                        placeholderIndex++;
                        inList = false;
                        listItems = [];
                        currentItem = '';
                    }
                    result.push(line);
                }
            }
            
            // Handle list at end of content
            if (inList) {
                if (currentItem) {
                    listItems.push(currentItem.trim());
                }
                if (listItems.length > 0) {
                    const formattedItems = listItems.map(content => {
                        const formatted = this._convertInlineFormatting(content);
                        return `<li>${formatted}</li>`;
                    }).join('\n');
                    const listHtml = `<ol style="${listStyle}">\n${formattedItems}\n</ol>`;
                    const placeholder = `LISTPLACEHOLDER${placeholderIndex}LISTPLACEHOLDER`;
                    listPlaceholders.push({ placeholder, html: listHtml });
                    result.push(placeholder);
                    placeholderIndex++;
                }
            }
            
            html = result.join('\n');
        }

        // DON'T restore placeholders here - return them for later restoration
        return { html, placeholders: listPlaceholders };
    }

    /**
     * Convert Markdown to plain text (strip all formatting)
     * @param {string} markdown - Markdown content to convert
     * @returns {string} - Plain text content
     */
    static toPlainText(markdown) {
        let text = markdown;

        // Remove headers
        text = text.replace(/^#{1,6}\s+/gm, '');

        // Remove bold/italic markers
        text = text.replace(/(\*\*|__)(.*?)\1/g, '$2');
        text = text.replace(/(\*|_)(.*?)\1/g, '$2');

        // Remove inline code markers
        text = text.replace(/`([^`]+)`/g, '$1');

        // Convert links to just the text part
        text = text.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');

        // Remove horizontal rules
        text = text.replace(/^[\s]*[-_*]{3,}[\s]*$/gm, '');

        // Remove list markers but keep content
        text = text.replace(/^[\s]*[-*•]\s+/gm, '• ');
        text = text.replace(/^[\s]*\d+\.\s+/gm, '• ');

        // Clean up extra whitespace
        text = text.replace(/\n{3,}/g, '\n\n');
        text = text.trim();

        return text;
    }

    /**
     * Convert inline markdown formatting (headers, bold, italic, links, code)
     * Used for processing content inside tables and alerts
     * @private
     * @param {string} text - Text with markdown formatting
     * @returns {string} - HTML formatted text
     */
    static _convertInlineFormatting(text) {
        let html = text;

        // Convert headers (### Header -> <h3>Header</h3>)
        // Process these BEFORE bold conversion to avoid conflicts with ### patterns
        html = html.replace(/^######\s+(.+)$/gm, '<h6>$1</h6>');
        html = html.replace(/^#####\s+(.+)$/gm, '<h5>$1</h5>');
        html = html.replace(/^####\s+(.+)$/gm, '<h4>$1</h4>');
        html = html.replace(/^###\s+(.+)$/gm, '<h3>$1</h3>');
        html = html.replace(/^##\s+(.+)$/gm, '<h2>$1</h2>');
        html = html.replace(/^#\s+(.+)$/gm, '<h1>$1</h1>');

        // Convert bold (**text** or __text__ -> <strong>text</strong>)
        html = html.replace(/(\*\*|__)(.+?)\1/g, '<strong>$2</strong>');

        // Convert italic (*text* or _text_ -> <em>text</em>)
        html = html.replace(/(\*|_)(.+?)\1/g, '<em>$2</em>');

        // Convert links [text](url) -> <a href="url">text</a>
        html = html.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>');

        // Convert inline code `code` -> <code>code</code>
        html = html.replace(/`([^`]+)`/g, '<code>$1</code>');

        return html;
    }

    /**
     * Generate URL-friendly slug from heading text (GitHub-style)
     * @private
     * @param {string} text - Heading text
     * @returns {string} - URL slug
     * 
     * @example
     * "✅ 1.3.2 - Marketplace Link" -> "132---marketplace-link"
     */
    static _generateSlug(text) {
        return text
            .toLowerCase()
            .replace(/[^\w\s-]/g, '') // Remove special characters except word chars, spaces, hyphens
            .replace(/\s+/g, '-')      // Replace spaces with hyphens
            .replace(/-+/g, '-')       // Replace multiple hyphens with single hyphen
            .replace(/^-|-$/g, '');    // Remove leading/trailing hyphens
    }
}

module.exports = MarkdownConverter;
