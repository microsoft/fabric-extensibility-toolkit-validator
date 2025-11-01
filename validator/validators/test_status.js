/**
 * Test Status Constants
 * Defines all possible test status values used throughout the validation system
 */

const chalk = require('chalk');

class TestStatus {
    /**
     * Test passed successfully
     */
    static PASS = 'PASS';
    
    /**
     * Test failed - blocking issue
     */
    static FAIL = 'FAIL';
    
    /**
     * Test passed with warnings - non-blocking issue
     */
    static WARNING = 'WARNING';
    
    /**
     * Test not yet executed or incomplete
     */
    static PENDING = 'PENDING';
    
    /**
     * Test was ignored (not applicable for current validation stage)
     */
    static IGNORED = 'IGNORED';
    
    /**
     * Get all valid status values
     * @returns {string[]} Array of all valid status values
     */
    static getAllStatuses() {
        return [
            TestStatus.PASS,
            TestStatus.FAIL,
            TestStatus.WARNING,
            TestStatus.PENDING,
            TestStatus.IGNORED
        ];
    }
    
    /**
     * Check if a status value is valid
     * @param {string} status - Status value to check
     * @returns {boolean} True if valid status
     */
    static isValid(status) {
        return TestStatus.getAllStatuses().includes(status);
    }
    
    /**
     * Get status icon for reports
     * @param {string} status - Status value
     * @returns {string} Unicode icon for the status
     */
    static getIcon(status) {
        const icons = TestStatus.getAllIcons()
        return icons[status] || '❓';
    }
    
    /**
     * Get all status icons
     * @returns {Object} Map of status to icon
     */
    static getAllIcons() {
        return {
            [TestStatus.PASS]: '✅',
            [TestStatus.FAIL]: '❌',
            [TestStatus.WARNING]: '⚠️',
            [TestStatus.PENDING]: '⏭️',
            [TestStatus.IGNORED]: '⚫'
        };
    }

    /**
     * Get chalk color function for a specific test status
     * Returns a chalk color function that can be used to colorize console output
     * 
     * @param {string} status - Test status (PASS, FAIL, WARNING, PENDING, ERROR, SKIP, IGNORED)
     * @returns {Function} Chalk color function
     * 
     * @example
     * const statusColor = TestStatus.getStatusColor(TestStatus.PASS);
     * console.log(statusColor(`Test passed`)); // Prints in green
     */
    static getStatusColor(status) {
        const colorMap = {
            [TestStatus.PASS]: chalk.green,
            [TestStatus.FAIL]: chalk.red,
            [TestStatus.WARNING]: chalk.yellow,
            [TestStatus.PENDING]: chalk.cyan,
            [TestStatus.IGNORED]: chalk.gray
        };
        return colorMap[status] || chalk.white;
    }

    /**
     * Check if status indicates completion (PASS, FAIL, WARNING)
     * @param {string} status - Status value
     * @returns {boolean} True if test is completed
     */
    static isCompleted(status) {
        return [TestStatus.PASS, TestStatus.FAIL, TestStatus.WARNING, TestStatus.IGNORED].includes(status);
    }
    
    /**
     * Check if status indicates a passing result (PASS or WARNING)
     * @param {string} status - Status value
     * @returns {boolean} True if test passed or has warnings
     */
    static isPassing(status) {
        return [TestStatus.PASS, TestStatus.WARNING].includes(status);
    }
    
    /**
     * Check if status indicates failure
     * @param {string} status - Status value
     * @returns {boolean} True if test failed
     */
    static isFailing(status) {
        return status === TestStatus.FAIL;
    }
    
    /**
     * Check if status indicates test is ignored
     * @param {string} status - Status value
     * @returns {boolean} True if test is ignored
     */
    static isIgnored(status) {
        return [TestStatus.IGNORED].includes(status);
    }

    /**
     * Check if status indicates warning
     * @param {string} status - Status value
     * @returns {boolean} True if test is warning
     */
    static isWarning(status) {
        return [TestStatus.WARNING].includes(status)
    }

    /**
     * Check if status indicates that the test is finished
     * @param {string} status - Status value
     * @returns {boolean} True if test is finshed or not
     */
    static isFinished(status) {
        return [TestStatus.PASS, TestStatus.FAIL, TestStatus.WARNING, TestStatus.IGNORED].includes(status);
    }

}

module.exports = TestStatus;
