import { IFlagshipConfig } from '../config/IFlagshipConfig';
import { ISdkManager } from '../main/ISdkManager';
import { EAIConfig } from '../type.local';
import { BucketingDTO } from '../types';
import { IWingifyOptions } from './IWingifyOptions';

export class WingifySdkManager implements ISdkManager {
  private wingifyOptions: IWingifyOptions;
  private logManager: IFlagshipConfig['logManager'];
  private vwoClient: any;
  private featureKeys: string[] = [];
  private eventKeys: Set<string> = new Set();

  constructor(wingifyOptions: IWingifyOptions, logManager?: IFlagshipConfig['logManager']) {
    this.wingifyOptions = wingifyOptions;
    this.logManager = logManager;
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
          level: wingifySdk.LogLevelEnum.DEBUG
        },
        ...restOptions // Spread all other provided VWO options (pollInterval, storage, etc)
      });

      // Extract and cache feature keys + event metric identifiers from Wingify settings
      try {
        this.extractSettingsKeys((this.vwoClient as any).settings);
      } catch (e) {
        console.error('[WingifySdkManager] Failed to extract Wingify settings keys:', e);
      }
    } catch (error: any) {
      console.error('[WingifySdkManager] Actual error from dynamic import:', error);
      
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

      if (this.logManager) {
        this.logManager.error(
          `Error initializing Wingify SDK: ${error instanceof Error ? error.message : String(error)}`,
          'WingifySdkManager'
        );
      }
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
    this.featureKeys = [];
    this.eventKeys.clear();
  }

  private extractSettingsKeys(settingsModel: any): void {
    if (!settingsModel) {
      return;
    }

    console.log('[WingifySdkManager] vwoClient.settings type:', typeof settingsModel, settingsModel?.constructor?.name);

    let features: any[] = [];
    if (typeof settingsModel.getFeatures === 'function') {
      features = settingsModel.getFeatures() || [];
      this.featureKeys = features.map((f: any) => typeof f.getKey === 'function' ? f.getKey() : f.key).filter(Boolean);
    } else if (Array.isArray(settingsModel.features)) {
      features = settingsModel.features;
      this.featureKeys = features.map((f: any) => f.key).filter(Boolean);
    } else {
      console.log('[WingifySdkManager] Settings keys:', Object.keys(settingsModel));
    }

    this.eventKeys.clear();
    for (const feature of features) {
      this.collectMetricIdentifiers(feature);
    }

    const holdouts = typeof settingsModel.getHoldouts === 'function'
      ? settingsModel.getHoldouts()
      : settingsModel.holdouts;

    if (Array.isArray(holdouts)) {
      for (const holdout of holdouts) {
        this.collectMetricIdentifiers(holdout);
      }
    }

    console.log('[WingifySdkManager] Discovered feature keys:', this.featureKeys);
    console.log('[WingifySdkManager] Discovered event keys:', Array.from(this.eventKeys));
  }

  private collectMetricIdentifiers(model: any): void {
    const metrics = typeof model.getMetrics === 'function'
      ? model.getMetrics()
      : model.metrics || model.m || [];

    if (!Array.isArray(metrics)) {
      return;
    }

    for (const metric of metrics) {
      const identifier = typeof metric.getIdentifier === 'function'
        ? metric.getIdentifier()
        : metric.identifier || metric.key;

      if (identifier) {
        this.eventKeys.add(String(identifier));
      }
    }
  }

  public getVwoClient(): any {
    return this.vwoClient;
  }

  public getFeatureKeys(): string[] {
    return this.featureKeys;
  }

  public getEventKeys(): string[] {
    return Array.from(this.eventKeys);
  }

  public isWingifyEvent(eventName: string): boolean {
    return this.eventKeys.has(eventName);
  }
}
