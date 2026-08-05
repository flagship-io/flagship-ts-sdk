import { DecisionManager } from '../decision/DecisionManager';
import { IHttpClient } from '../utils/HttpClient';
import { IFlagshipConfig } from '../config/IFlagshipConfig';
import { ITrackingManager } from '../api/ITrackingManager';
import { VisitorAbstract } from '../visitor/VisitorAbstract';
import { CampaignDTO } from '../types';
import { WingifySdkManager } from './WingifySdkManager';
import { WingifyContextMapper } from './WingifyContextMapper';

type WingifyConstructorParam = {
  httpClient: IHttpClient;
  config: IFlagshipConfig;
  trackingManager: ITrackingManager;
  flagshipInstanceId?: string;
  sdkManager: WingifySdkManager;
};

export class WingifyDecisionManager extends DecisionManager {
  private sdkManager: WingifySdkManager;

  public constructor(param: WingifyConstructorParam) {
    super(param);
    this.sdkManager = param.sdkManager;
  }

  public getSdkManager(): WingifySdkManager {
    return this.sdkManager;
  }

  public async getCampaignsAsync(visitor: VisitorAbstract): Promise<CampaignDTO[] | null> {
    const vwoClient = this.sdkManager.getVwoClient();
    if (!vwoClient) {
      return null;
    }

    const featureKeys = this.sdkManager.getFeatureKeys();
    const wingifyContext = WingifyContextMapper.mapContext(visitor);
    const campaigns: CampaignDTO[] = [];

    // Evaluate each Wingify feature
    for (const featureKey of featureKeys) {
      try {
        const flag = await vwoClient.getFlag(featureKey, wingifyContext);
        
        // Check if flag is enabled and get variables
        const isEnabled = flag.isEnabled();
        const variables = flag.getVariables();
        
        // Flatten variables into modifications  
        const modificationsValue: Record<string, any> = {};
        
        // Store the entire variables map under the feature key
        // so that visitor.getFlag('checkoutFlow').getValue() works
        if (variables && variables.length > 0) {
          // All variables are stored flat for individual variable access
          variables.forEach((variable: any) => {
            modificationsValue[variable.key] = variable.value;
          });
        } else if (isEnabled) {
          // fallback if just a simple flag toggle
          modificationsValue[featureKey] = true;
        }

        // Always push the campaign keyed by the feature key itself
        // so that getFlag('checkoutFlow') finds it in wingifyFlagsData
        campaigns.push({
          id: featureKey,
          variationGroupId: featureKey,
          type: 'ab',
          variation: {
            id: `${featureKey}_variation`,
            modifications: {
              type: 'FLAG',
              value: {
                [featureKey]: Object.keys(modificationsValue).length > 0 ? modificationsValue : isEnabled // Feature key payload e.g., getFlag('checkoutFlow')
              }
            }
          }
        });
      } catch (error) {
        if (this.config.logManager) {
          this.config.logManager.error(
            `Error evaluating Wingify flag ${featureKey}: ${error instanceof Error ? error.message : String(error)}`,
            'WingifyDecisionManager'
          );
        }
      }
    }

    return campaigns;
  }
}
