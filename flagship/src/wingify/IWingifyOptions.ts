/**
 * Configuration options for the Wingify FME (Feature Management & Experimentation) SDK.
 * Pass this as the optional `wingifyOptions` parameter to `Flagship.start()`.
 * All options are forwarded as-is to the Wingify SDK `init()`.
 *
 * Declared locally (not imported from `wingify-fme-node-sdk`) because that package is an
 * optional peer dependency: published typings must compile when it is not installed.
 */
export interface IWingifyOptions {
  accountId: string;
  sdkKey: string;
  isDevelopmentMode?: boolean;
  storage?: Record<string, any>;
  gatewayService?: Record<string, any>;
  pollInterval?: number;
  logger?: Record<string, any>;
  segmentation?: Record<string, any>;
  integrations?: Record<string, any>;
  network?: Record<string, any>;
  platform?: string;
  shouldWaitForTrackingCalls?: boolean;
  settings?: Record<string, any>;
  batchEventData?: Record<string, any>;
  isUsageStatsDisabled?: boolean;
  clientStorage?: Record<string, any>;
  retryConfig?: Record<string, any>;
  httpsAgentConfig?: Record<string, any>;
  proxyUrl?: string;
  isAliasingEnabled?: boolean;
  edgeConfig?: Record<string, any>;
  browserConfig?: Record<string, any>;
  sdkMeta?: Record<string, any>;
  isBatchingDisabled?: boolean;
  /** Any other Wingify SDK init option. */
  [key: string]: any;
}
