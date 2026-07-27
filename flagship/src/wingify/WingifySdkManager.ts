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

      // Extract and cache feature keys from Wingify settings
      try {
        const settingsModel = (this.vwoClient as any).settings;
        console.log('[WingifySdkManager] vwoClient.settings type:', typeof settingsModel, settingsModel?.constructor?.name);

        let features: any[] = [];
        if (settingsModel && typeof settingsModel.getFeatures === 'function') {
          features = settingsModel.getFeatures() || [];
          this.featureKeys = features.map((f: any) => typeof f.getKey === 'function' ? f.getKey() : f.key).filter(Boolean);
        } else if (settingsModel && Array.isArray(settingsModel.features)) {
          features = settingsModel.features;
          this.featureKeys = features.map((f: any) => f.key).filter(Boolean);
        } else {
          console.log('[WingifySdkManager] Settings keys:', settingsModel ? Object.keys(settingsModel) : 'null');
        }
        console.log('[WingifySdkManager] Discovered feature keys:', this.featureKeys);
      } catch (e) {
        console.error('[WingifySdkManager] Failed to extract feature keys:', e);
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
  }

  public getVwoClient(): any {
    return this.vwoClient;
  }

  public getFeatureKeys(): string[] {
    return this.featureKeys;
  }
}
