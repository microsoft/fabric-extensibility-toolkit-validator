/**
 * Validation Store Module Entry Point
 * ===================================
 * 
 * Exports all validation store functionality including stores, interfaces, and factory.
 * Provides convenient access to validation metadata storage abstraction layer.
 * 
 * Usage Examples:
 * --------------
 * 
 * ```javascript
 * const { ValidationStoreFactory, LocalValidationStore } = require('./metadata');
 * 
 * // Create store through factory (recommended)
 * const factory = new ValidationStoreFactory();
 * const store = await factory.create('local');
 * 
 * // Direct store instantiation
 * const localStore = new LocalValidationStore({ resultsDir: './custom-results' });
 * await localStore.initialize();
 * 
 * // Use with validation context
 * const contextStore = await factory.createForContext(validationContext);
 * ```
 * 
 * Store Types:
 * -----------
 * - **LocalValidationStore**: Local filesystem JSON storage
 * - **ValidationStoreInterface**: Abstract base class for custom stores
 * 
 * @module validator/metadata
 */

const ValidationStoreInterface = require('./validation_store_interface');
const LocalValidationStore = require('./local_validation_store');
const ValidationStoreFactory = require('./validation_store_factory');

module.exports = {
    ValidationStoreInterface,
    LocalValidationStore,
    ValidationStoreFactory
};