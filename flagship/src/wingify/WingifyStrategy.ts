import { DefaultStrategy } from '../visitor/DefaultStrategy';
import { FlagDTO, IHit } from '../types';
import { HitAbstract } from '../hit/HitAbstract';
import { WingifySdkManager } from './WingifySdkManager';
import { WingifyContextMapper } from './WingifyContextMapper';
import { Event } from '../hit/Event';
import { Transaction } from '../hit/Transaction';

export class WingifyStrategy extends DefaultStrategy {
  /**
   * Overrides sendActivate to prevent AB Tasty's double tracking for Wingify campaigns.
   * Wingify tracks activation when evaluating the flag (in WingifyDecisionManager via getFlag).
   */
  protected async sendActivate(_flagDto: FlagDTO, _defaultValue?: unknown): Promise<void> {
    // No-op: do not send activate to AB Tasty tracking manager when in Wingify mode.
    // If we wanted to route to a different Wingify tracker, we would do it here.
  }

  public async sendHit(hit: IHit | HitAbstract): Promise<void> {
    const decisionManager = this.visitor.configManager.decisionManager as any;
    const vwoClient = decisionManager.sdkManager?.getVwoClient();

    if (!vwoClient) {
      return;
    }

    let hitInstance: any = hit;
    if (typeof (hit as any).toObject !== 'function') {
      // It is an IHit, not a HitAbstract. Wait, for simplicity let's rely on hit properties
    }
    
    // We only map specific hit types to Wingify (e.g. EVENT and TRANSACTION)
    const hitType = (hit as any).type?.toUpperCase() || (hit as any)._type?.toUpperCase();

    try {
      const wingifyContext = WingifyContextMapper.mapContext(this.visitor);
      
      if (hitType === 'EVENT' || hitInstance instanceof Event) {
        const action = (hit as any).action || (hit as any)._action;
        if (action) {
          const properties = {
            category: (hit as any).category || (hit as any)._category,
            label: (hit as any).label || (hit as any)._label,
            value: (hit as any).value || (hit as any)._value
          };
          vwoClient.trackEvent(action, wingifyContext, properties);
        }
      } else if (hitType === 'TRANSACTION' || hitInstance instanceof Transaction) {
        const transactionId = (hit as any).transactionId || (hit as any)._transactionId;
        if (transactionId) {
          const properties = {
            affiliation: (hit as any).affiliation || (hit as any)._affiliation,
            totalRevenue: (hit as any).totalRevenue || (hit as any)._totalRevenue,
            shipping: (hit as any).shipping || (hit as any)._shipping,
            taxes: (hit as any).taxes || (hit as any)._taxes,
            currency: (hit as any).currency || (hit as any)._currency,
            couponCode: (hit as any).couponCode || (hit as any)._couponCode,
            itemCount: (hit as any).itemCount || (hit as any)._itemCount,
            paymentMethod: (hit as any).paymentMethod || (hit as any)._paymentMethod
          };
          vwoClient.trackEvent('transaction', wingifyContext, properties);
        }
      } else {
        // Fallback: send other hit types to AB Tasty? Or drop them? 
        // We drop them since this is for Wingify only. 
      }
    } catch (error) {
      if (this.config.logManager) {
        this.config.logManager.error(
          `Error tracking Wingify event: ${error instanceof Error ? error.message : String(error)}`,
          'WingifyStrategy'
        );
      }
    }
  }

  public async sendHits(hits: HitAbstract[] | IHit[]): Promise<void> {
    for (const hit of hits) {
      await this.sendHit(hit);
    }
  }
}
