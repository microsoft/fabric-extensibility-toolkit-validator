/**
 * Test Groups Configuration
 * Centralized definition of all validation groups available in the system
 * This makes it easier to add new groups and maintain consistency across the codebase
 */

const TEST_GROUPS = {
    PRODUCT: {
        id: 'Product',
        name: 'Product tests',
        description: 'Product Management validation tests covering business requirements and functionality',
        defaultSelected: true
    },
    UX: {
        id: 'UX',
        name: 'User Experience tests',
        description: 'User Experience validation tests covering design guidelines and usability',
        defaultSelected: true
    }
};

/**
 * Get all available groups as an array
 * @returns {Array<Object>} Array of group objects with id, name, and description
 */
function getAllGroups() {
    return Object.values(TEST_GROUPS);
}

/**
 * Get group choices formatted for inquirer prompts
 * @returns {Array<Object>} Array of choices with name, value, and checked properties
 */
function getGroupChoices() {
    return Object.values(TEST_GROUPS).map(group => ({
        name: group.name,
        value: group.id,
        checked: group.defaultSelected
    }));
}

/**
 * Get group IDs as an array
 * @returns {Array<string>} Array of group IDs
 */
function getGroupIds() {
    return Object.values(TEST_GROUPS).map(group => group.id);
}

/**
 * Get default selected groups
 * @returns {Array<string>} Array of default selected group IDs
 */
function getDefaultGroups() {
    return Object.values(TEST_GROUPS)
        .filter(group => group.defaultSelected)
        .map(group => group.id);
}

/**
 * Check if a group ID is valid
 * @param {string} groupId - Group ID to validate
 * @returns {boolean} True if valid group ID
 */
function isValidGroup(groupId) {
    return getGroupIds().includes(groupId);
}

/**
 * Get group by ID
 * @param {string} groupId - Group ID to find
 * @returns {Object|null} Group object or null if not found
 */
function getGroupById(groupId) {
    return Object.values(TEST_GROUPS).find(group => group.id === groupId) || null;
}

module.exports = {
    TEST_GROUPS,
    getAllGroups,
    getGroupChoices,
    getGroupIds,
    getDefaultGroups,
    isValidGroup,
    getGroupById
};