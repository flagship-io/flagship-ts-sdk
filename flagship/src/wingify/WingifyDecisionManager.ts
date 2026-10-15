import { DecisionManager } from '../decision/DecisionManager';
import { IHttpClient } from '../utils/HttpClient';
import { IFlagshipConfig } from '../config/IFlagshipConfig';
import { ITrackingManager } from '../api/ITrackingManager';
import { VisitorAbstract } from '../visitor/VisitorAbstract';
import { CampaignDTO } from '../types';
import { logError } from '../utils/utils';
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

    const wingifyContext = WingifyContextMapper.mapContext(visitor);
    const campaigns: CampaignDTO[] = [];

    // Clear previous Wingify Flag instances for this visitor before re-fetching.
    visitor.wingifyFlagInstances = new Map();

    try {
      // fetchFlags does not send variationShown; exposure is deferred to getValue / visitorExposed.
      // null evaluates every feature in the current Wingify settings.
      const flagsByKey: Record<string, any> = await vwoClient.fetchFlags(null, wingifyContext);

      for (const featureKey of Object.keys(flagsByKey)) {
        const flag = flagsByKey[featureKey];
        if (!flag) {
          continue;
        }

        // Keep Flag instance so exposeResult() can send the deferred impression stash later.
        visitor.wingifyFlagInstances.set(featureKey, flag);

        const isEnabled = typeof flag.isEnabled === 'function' ? flag.isEnabled() : false;
        const variables = typeof flag.getVariables === 'function' ? flag.getVariables() : [];

        const modificationsValue: Record<string, any> = {};

        if (variables && variables.length > 0) {
          variables.forEach((variable: any) => {
            modificationsValue[variable.key] = variable.value;
          });
        } else if (isEnabled) {
          modificationsValue[featureKey] = true;
        }

        campaigns.push({
          id: featureKey,
          variationGroupId: featureKey,
          type: 'ab',
          variation: {
            id: `${featureKey}_variation`,
            modifications: {
              type: 'FLAG',
              value: {
                [featureKey]: Object.keys(modificationsValue).length > 0 ? modificationsValue : isEnabled
              }
            }
          }
        });
      }
    } catch (error) {
      logError(
        this.config,
        `Error evaluating Wingify flags: ${error instanceof Error ? error.message : String(error)}`,
        'WingifyDecisionManager'
      );
    }

    return campaigns;
  }
}
