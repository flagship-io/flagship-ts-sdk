import { IFlagshipConfig } from '../config/IFlagshipConfig.ts';
import { ISdkManager } from '../main/ISdkManager.ts';
import { EAIConfig } from '../type.local.ts';
import { BucketingDTO } from '../types.ts';
import { logError } from '../utils/utils.ts';
import { IWingifyOptions } from './IWingifyOptions.ts';
import { loadWingifySdk } from './wingifySdkImporter.ts';

export class WingifySdkManager implements ISdkManager {
  private wingifyOptions: IWingifyOptions;
  private config: IFlagshipConfig;
  private vwoClient: any;
  /** Set while wingify-fme-node-sdk init() is in flight (e.g. React Strict Mode overlapping start). */
  private wingifyClientInitPromise?: Promise<void>;
  private eventKeys: Set<string> = new Set();
  /**
   * The vwoClient.settings object eventKeys were built from. Wingify replaces this object
   * on every settings refresh (polling, webhook, updateSettings), so a new reference means stale keys.
   */
  private eventKeysSource: unknown;

  constructor(wingifyOptions: IWingifyOptions, config: IFlagshipConfig) {
    this.wingifyOptions = wingifyOptions;
    this.config = config;
  }

  public async initSdk(): Promise<void> {
    const initPromise = this.createWingifyClient();
    this.wingifyClientInitPromise = initPromise;
    try {
      await initPromise;
    } finally {
      if (this.wingifyClientInitPromise === initPromise) {
        this.wingifyClientInitPromise = undefined;
      }
    }
  }

  private async createWingifyClient(): Promise<void> {
    try {
      const wingifySdk = await loadWingifySdk();

      const { accountId, sdkKey, ...restOptions } = this.wingifyOptions;

      this.vwoClient = await wingifySdk.init({
        accountId,
        sdkKey,
        logger: { level: wingifySdk.LogLevelEnum.INFO },
        ...restOptions // Spread all other provided VWO options (pollInterval, storage, etc)
      } as Parameters<typeof wingifySdk.init>[0]);

      this.refreshEventKeysIfSettingsChanged();
    } catch (error: any) {
      // Detect if the error is specifically due to the optional peer dependency not being installed
      const isMissingPackage =
        error?.code === 'MODULE_NOT_FOUND' ||
        error?.message?.includes('wingify-fme-node-sdk') ||
        error?.message?.includes('Cannot find module');

      if (isMissingPackage) {
        throw new Error(
          '[Flagship SDK] wingify-fme-node-sdk is not installed, but wingifyOptions were provided to Flagship.start().\n' +
          'To enable the Wingify/VWO integration, run:\n' +
          '  npm install wingify-fme-node-sdk\n' +
          'or:\n' +
          '  yarn add wingify-fme-node-sdk\n' +
          'If you are not using Wingify, simply remove the wingifyOptions parameter from Flagship.start().'
        );
      }

      logError(
        this.config,
        `Error initializing Wingify SDK: ${error instanceof Error ? error.message : String(error)}`,
        'WingifySdkManager'
      );
      throw error;
    }
  }

  public getBucketingContent(): BucketingDTO | undefined {
    return undefined; // Not applicable for Wingify
  }

  public getEAIConfig(): EAIConfig | undefined {
    return undefined; // Not applicable
  }

  /**
   * Clears metric routing state and drops the client reference held by this manager.
   */
  private clearWingifyIntegrationState(): void {
    this.vwoClient = undefined;
    this.eventKeys.clear();
    this.eventKeysSource = undefined;
  }

  /**
   * Fully stops the Wingify client before Flagship re-initialize.
   * Awaits in-flight init and shutdown so polling cannot overlap the next init
   * (required for React Strict Mode / overlapping Flagship.start() calls).
   * Not used from Flagship.close() — close() remains flush-only.
   */
  public async disposeForReinitialize(): Promise<void> {
    const pendingInit = this.wingifyClientInitPromise;
    if (pendingInit) {
      try {
        await pendingInit;
      } catch {
        // Init may have failed; still attempt shutdown if a client was partially created.
      }
    }

    const vwoClientToShutdown = this.vwoClient;
    this.clearWingifyIntegrationState();

    if (!vwoClientToShutdown || typeof vwoClientToShutdown.shutdown !== 'function') {
      return;
    }

    try {
      await vwoClientToShutdown.shutdown();
    } catch (error: unknown) {
      logError(
        this.config,
        `Error shutting down Wingify client during SDK reset: ${
          error instanceof Error ? error.message : String(error)
        }`,
        'WingifySdkManager'
      );
    }
  }

  /**
   * ISdkManager hook; prefer disposeForReinitialize() from Flagship.initializeSdk when async teardown is possible.
   */
  public resetSdk(): void {
    const vwoClientToShutdown = this.vwoClient;
    this.clearWingifyIntegrationState();

    if (!vwoClientToShutdown || typeof vwoClientToShutdown.shutdown !== 'function') {
      return;
    }

    void vwoClientToShutdown.shutdown().catch((error: unknown) => {
      logError(
        this.config,
        `Error shutting down Wingify client during SDK reset: ${
          error instanceof Error ? error.message : String(error)
        }`,
        'WingifySdkManager'
      );
    });
  }

  /**
   * Rebuilds eventKeys only when vwoClient.settings has been replaced since the last build.
   * Never throws: on failure the previous keys are kept so hit routing keeps working.
   */
  private refreshEventKeysIfSettingsChanged(): void {
    const settingsModel = this.vwoClient?.settings;
    if (!settingsModel || settingsModel === this.eventKeysSource) {
      return;
    }

    this.eventKeysSource = settingsModel;

    try {
      this.eventKeys = this.extractEventKeys(settingsModel);
    } catch (error) {
      logError(
        this.config,
        `Failed to read Wingify metrics from settings: ${error instanceof Error ? error.message : String(error)}`,
        'WingifySdkManager'
      );
    }
  }

  private extractEventKeys(settingsModel: any): Set<string> {
    const eventKeys = new Set<string>();

    const features = typeof settingsModel.getFeatures === 'function'
      ? settingsModel.getFeatures()
      : settingsModel.features;

    if (Array.isArray(features)) {
      for (const feature of features) {
        this.collectMetricIdentifiers(feature, eventKeys);
      }
    }

    const holdouts = typeof settingsModel.getHoldouts === 'function'
      ? settingsModel.getHoldouts()
      : settingsModel.holdouts;

    if (Array.isArray(holdouts)) {
      for (const holdout of holdouts) {
        this.collectMetricIdentifiers(holdout, eventKeys);
      }
    }

    return eventKeys;
  }

  private collectMetricIdentifiers(model: any, eventKeys: Set<string>): void {
    if (!model) {
      return;
    }

    const metrics = typeof model.getMetrics === 'function'
      ? model.getMetrics()
      : model.metrics || model.m || [];

    if (!Array.isArray(metrics)) {
      return;
    }

    for (const metric of metrics) {
      if (!metric) {
        continue;
      }

      const identifier = typeof metric.getIdentifier === 'function'
        ? metric.getIdentifier()
        : metric.identifier || metric.key;

      if (identifier) {
        eventKeys.add(String(identifier));
      }
    }
  }

  public getVwoClient(): any {
    return this.vwoClient;
  }

  /**
   * Sends Wingify events still waiting in its batch queue. Never throws.
   * Skipped when Wingify has no batch queue (batching disabled or gateway service used),
   * since flushEvents() logs an error in that case.
   */
  public async flushEvents(): Promise<void> {
    if (!this.vwoClient || typeof this.vwoClient.flushEvents !== 'function') {
      return;
    }

    const { isBatchingDisabled, gatewayService } = this.wingifyOptions;
    const hasGatewayService = !!gatewayService && Object.keys(gatewayService).length > 0;
    if (isBatchingDisabled === true || hasGatewayService) {
      return;
    }

    try {
      await this.vwoClient.flushEvents();
    } catch (error) {
      logError(
        this.config,
        `Error flushing Wingify events: ${error instanceof Error ? error.message : String(error)}`,
        'WingifySdkManager'
      );
    }
  }

  public getEventKeys(): string[] {
    this.refreshEventKeysIfSettingsChanged();
    return Array.from(this.eventKeys);
  }

  public isWingifyEvent(eventName: string): boolean {
    this.refreshEventKeysIfSettingsChanged();
    return this.eventKeys.has(eventName);
  }
}
