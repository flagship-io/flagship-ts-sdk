import type { IWingifyOptions as NativeWingifyOptions } from 'wingify-fme-node-sdk';

/**
 * Configuration options for the Wingify FME (Feature Management & Experimentation) SDK.
 * Pass this as the optional `wingifyOptions` parameter to `Flagship.start()`.
 * This interface extends the official IWingifyOptions from the Wingify SDK, so all
 * native VWO initialization options (pollInterval, logger, storage, etc.) are strictly typed and supported.
 */
export interface IWingifyOptions extends NativeWingifyOptions {
  // All options including accountId, sdkKey, pollInterval, logger, etc.
  // are natively inherited with their correct strict types.
}
