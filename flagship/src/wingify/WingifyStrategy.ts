import { DefaultStrategy } from '../visitor/DefaultStrategy';
import { FlagDTO, IHit } from '../types';
import { HitAbstract } from '../hit/HitAbstract';
import { PROCESS_SEND_HIT } from '../enum/FlagshipConstant';
import { WingifyDecisionManager } from './WingifyDecisionManager';
import { WingifyHitMapper } from './WingifyHitMapper';

export class WingifyStrategy extends DefaultStrategy {
  /**
   * Overrides sendActivate to prevent AB Tasty's double tracking for Wingify campaigns.
   * Wingify tracks activation when evaluating the flag (in WingifyDecisionManager via getFlag).
   */
  protected async sendActivate(_flagDto: FlagDTO, _defaultValue?: unknown): Promise<void> {
    // No-op: do not send activate to AB Tasty tracking manager when in Wingify mode.
  }

  public async sendHit(hit: IHit | HitAbstract): Promise<void> {
    if (!this.hasTrackingManager(PROCESS_SEND_HIT)) {
      return;
    }

    const wingifyDecisionManager = this.configManager.wingifyDecisionManager as WingifyDecisionManager | undefined;
    const wingifySdkManager = wingifyDecisionManager?.getSdkManager();
    if (wingifySdkManager) {
      await WingifyHitMapper.trackIfWingifyEvent(this.visitor, wingifySdkManager, hit);
    }
  }

  public async sendHits(hits: HitAbstract[] | IHit[]): Promise<void> {
    for (const hit of hits) {
      await this.sendHit(hit as IHit | HitAbstract);
    }
  }
}
