/**
 * Downloaders Module
 * Entry point for manifest and data downloaders
 */

const ManifestDownloader = require('./manifest_downloader');
const AttestationDownloader = require('./attestation_downloader');

module.exports = {
    ManifestDownloader,
    AttestationDownloader
};
