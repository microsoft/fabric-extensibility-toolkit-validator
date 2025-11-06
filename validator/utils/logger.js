/**
 * Logger Configuration
 * 
 * Provides centralized logging configuration using Winston.
 * Logs are written to validation-specific directories under _logs folder.
 * 
 * Features:
 * - Date-time based log files
 * - Multiple log levels (error, warn, info, debug)
 * - Browser-specific logging with [browser] prefix for filtering
 * - File-only output (no console clutter)
 * - Single combined file output for all validation activities
 * 
 * Usage:
 *   const logger = require('./utils/logger');
 *   logger.info('General information');
 *   logger.browserInfo('Browser-specific information');
 *   logger.warn('Warning message');
 *   logger.error('Error message');
 */

const winston = require('winston');
const path = require('path');
const fs = require('fs');

class Logger {
    constructor() {
        this.loggers = new Map(); // Store per-validation loggers
        this.defaultLogger = null;
    }

    /**
     * Initialize logger for a specific validation context
     * @param {string} validationDir - Validation directory path
     * @param {string} validationId - Validation ID for log naming
     * @returns {winston.Logger} Configured logger instance
     */
    initializeLogger(validationDir, validationId) {
        // Use only validationId as key to ensure same validation gets same logger
        const logKey = validationId;
        
        if (this.loggers.has(logKey)) {
            return this.loggers.get(logKey);
        }

        // Create logs directory
        const logsDir = path.join(validationDir, '_logs');
        if (!fs.existsSync(logsDir)) {
            fs.mkdirSync(logsDir, { recursive: true });
        }

        let logFile;
        
        // Check if any log file already exists for this validation ID
        if (fs.existsSync(logsDir)) {
            const existingFiles = fs.readdirSync(logsDir)
                .filter(file => file.startsWith(`validation_${validationId}_`) && file.endsWith('.log'))
                .sort(); // Get files in order
            
            if (existingFiles.length > 0) {
                // Use the first (oldest) existing log file
                logFile = path.join(logsDir, existingFiles[0]);
            }
        }
        
        // If no existing log file found, create new one with timestamp
        if (!logFile) {
            const timestamp = new Date().toISOString().replace(/[:.]/g, '-').substring(0, 19);
            logFile = path.join(logsDir, `validation_${validationId}_${timestamp}.log`);
        }

        // Configure Winston logger with single file only
        const logger = winston.createLogger({
            level: 'debug',
            format: winston.format.combine(
                winston.format.timestamp({
                    format: 'YYYY-MM-DD HH:mm:ss'
                }),
                winston.format.errors({ stack: true }),
                winston.format.printf(({ timestamp, level, message, service, stack }) => {
                    const servicePrefix = service ? `[${service}] ` : '';
                    const logMessage = `${timestamp} [${level.toUpperCase()}] ${servicePrefix}${message}`;
                    return stack ? `${logMessage}\n${stack}` : logMessage;
                })
            ),
            transports: [
                // Single combined log file only (no console output)
                new winston.transports.File({
                    filename: logFile,
                    level: 'debug',
                    options: { flags: 'a' } // Always append to preserve existing content
                })
            ]
        });

        // Add browser-specific logging methods
        logger.browserInfo = (message) => {
            logger.info(message, { service: 'browser' });
        };

        logger.browserWarn = (message) => {
            logger.warn(message, { service: 'browser' });
        };

        logger.browserError = (message) => {
            logger.error(message, { service: 'browser' });
        };

        logger.browserDebug = (message) => {
            logger.debug(message, { service: 'browser' });
        };

        // Store logger
        this.loggers.set(logKey, logger);
        this.defaultLogger = logger;

        logger.info(`Logger initialized for validation ${validationId}`);
        logger.info(`Log file created: ${logFile}`);

        return logger;
    }

    /**
     * Get logger for current validation context
     * @returns {winston.Logger} Logger instance
     */
    getLogger() {
        if (this.defaultLogger) {
            return this.defaultLogger;
        }
        
        // Create a basic console logger as fallback
        return winston.createLogger({
            level: 'info',
            format: winston.format.combine(
                winston.format.colorize(),
                winston.format.printf(({ level, message }) => message) // Just the message, no level prefix
            ),
            transports: [
                new winston.transports.Console()
            ]
        });
    }

    /**
     * Set the default logger (for use when validation context changes)
     * @param {winston.Logger} logger - Logger instance to set as default
     */
    setDefaultLogger(logger) {
        this.defaultLogger = logger;
    }

    /**
     * Cleanup loggers (call when validation is complete)
     */
    cleanup() {
        for (const logger of this.loggers.values()) {
            logger.close();
        }
        this.loggers.clear();
        this.defaultLogger = null;
    }
}

// Export singleton instance
const loggerInstance = new Logger();

// Add convenience methods to module exports
module.exports = {
    initialize: (validationDir, validationId) => loggerInstance.initializeLogger(validationDir, validationId),
    getLogger: () => loggerInstance.getLogger(),
    setDefault: (logger) => loggerInstance.setDefaultLogger(logger),
    cleanup: () => loggerInstance.cleanup(),
    
    // Convenience methods that use the current logger
    info: (message) => loggerInstance.getLogger().info(message),
    warn: (message) => loggerInstance.getLogger().warn(message),
    error: (message) => loggerInstance.getLogger().error(message),
    debug: (message) => loggerInstance.getLogger().debug(message),
    
    // Browser-specific logging (use the current logger's browser methods if available)
    browserInfo: (message) => {
        const currentLogger = loggerInstance.getLogger();
        if (currentLogger.browserInfo) {
            currentLogger.browserInfo(message);
        } else {
            currentLogger.info(message, { service: 'browser' });
        }
    },
    browserWarn: (message) => {
        const currentLogger = loggerInstance.getLogger();
        if (currentLogger.browserWarn) {
            currentLogger.browserWarn(message);
        } else {
            currentLogger.warn(message, { service: 'browser' });
        }
    },
    browserError: (message) => {
        const currentLogger = loggerInstance.getLogger();
        if (currentLogger.browserError) {
            currentLogger.browserError(message);
        } else {
            currentLogger.error(message, { service: 'browser' });
        }
    },
    browserDebug: (message) => {
        const currentLogger = loggerInstance.getLogger();
        if (currentLogger.browserDebug) {
            currentLogger.browserDebug(message);
        } else {
            currentLogger.debug(message, { service: 'browser' });
        }
    }
};