/**
 * 
 * Exports all validator classes for workload validation
 */

const BaseValidator = require('./base_validator');
const ImageValidator = require('./image_validator');
const ImagesValidator = require('./images_validator');
const ManifestImageAssetsValidator = require('./manifest_image_assets_validator');
const AttestationValidator = require('./attestation_validator');
const ManifestValidator = require('./manifest_validator');
const LinkValidator = require('./link_validator');
const ManualValidator = require('./manual_validator');
const UXValidator = require('./ux_validator');
const TestStatus = require('./test_status');

module.exports = {
    BaseValidator,
    ImageValidator,
    ImagesValidator,
    ManifestImageAssetsValidator,
    AttestationValidator,
    ManifestValidator,
    LinkValidator,
    ManualValidator,
    UXValidator,
    TestStatus
};
