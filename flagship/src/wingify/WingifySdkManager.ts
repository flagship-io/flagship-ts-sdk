import { IFlagshipConfig } from '../config/IFlagshipConfig';
import { ISdkManager } from '../main/ISdkManager';
import { EAIConfig } from '../type.local';
import { BucketingDTO } from '../types';
import { logError } from '../utils/utils';
import { IWingifyOptions } from './IWingifyOptions';

export class WingifySdkManager implements ISdkManager {
  private wingifyOptions: IWingifyOptions;
  private config: IFlagshipConfig;
  private vwoClient: any;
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
    try {
      // Dynamically import Wingify SDK
      const wingifySdk = await import('wingify-fme-node-sdk');

      const { accountId, sdkKey, ...restOptions } = this.wingifyOptions;

      this.vwoClient = await wingifySdk.init({
        accountId,
        sdkKey,
        logger: {
          level: wingifySdk.LogLevelEnum.INFO
        },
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

  public resetSdk(): void {
    this.vwoClient = undefined;
    this.eventKeys.clear();
    this.eventKeysSource = undefined;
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
