'use strict'

/**
 * React Native webpack only — Wingify client bundle (not Node ESM).
 * Literal path so webpack inlines the client SDK (no Metro `http` resolution).
 */
module.exports = require('../../node_modules/wingify-fme-node-sdk/dist/client/wingify-fme-javascript-sdk.min.js')